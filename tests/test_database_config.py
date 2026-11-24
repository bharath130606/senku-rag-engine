import io
import os
import tempfile
import unittest
from argparse import Namespace
from contextlib import ExitStack, redirect_stdout
from pathlib import Path
from unittest.mock import patch

import numpy as np

from app import database_config
from scripts import (
    generate_job_embeddings,
    grounded_explainer,
    import_linkedin_technology,
    parse_linkedin_skills,
    retrieve_job_evidence,
)

TEST_DSN = "dbname=unit_test"


class DatabaseConfigTests(unittest.TestCase):
    def setUp(self):
        stack = ExitStack()
        self.addCleanup(stack.close)
        directory = stack.enter_context(tempfile.TemporaryDirectory())
        self.env_file = Path(directory) / ".env"
        stack.enter_context(patch.object(database_config, "ENV_FILE", self.env_file))
        stack.enter_context(patch.dict(os.environ, {}, clear=True))

    def test_project_dotenv_fallback_and_environment_precedence(self):
        self.env_file.write_text(
            "DATABASE_URL=dbname=dotenv\nSENKU_DSN=dbname=legacy_dotenv\n",
            encoding="utf-8",
        )
        self.assertEqual(database_config.get_database_url(), "dbname=dotenv")
        self.assertEqual(
            database_config.get_database_url("SENKU_DSN"), "dbname=legacy_dotenv"
        )

        os.environ["DATABASE_URL"] = TEST_DSN
        self.assertEqual(database_config.get_database_url("SENKU_DSN"), TEST_DSN)
        os.environ["SENKU_DSN"] = "dbname=legacy_env"
        self.assertEqual(
            database_config.get_database_url("SENKU_DSN"), "dbname=legacy_env"
        )

    def test_missing_and_blank_settings_raise_without_a_default(self):
        for value in (None, "", "   "):
            with self.subTest(value=value):
                if value is not None:
                    os.environ["DATABASE_URL"] = value
                with self.assertRaisesRegex(RuntimeError, "DATABASE_URL is missing"):
                    database_config.get_database_url()

        self.env_file.write_text("SENKU_DSN=\nDATABASE_URL=\n", encoding="utf-8")
        with self.assertRaisesRegex(RuntimeError, "SENKU_DSN or DATABASE_URL is missing"):
            database_config.get_database_url("SENKU_DSN")

    def test_grounded_explainer_reports_missing_config_before_model_or_db(self):
        with (
            patch.object(grounded_explainer, "SentenceTransformer") as model,
            patch.object(grounded_explainer.psycopg, "connect") as connect,
            self.assertRaisesRegex(RuntimeError, "DATABASE_URL is missing"),
        ):
            grounded_explainer.retrieve_unique_job_evidence("python", "DATA", "Associate")
        model.assert_not_called()
        connect.assert_not_called()

    def test_psycopg_retrieval_preserves_vector_registration_and_query_parameters(self):
        os.environ["DATABASE_URL"] = TEST_DSN
        for module in (grounded_explainer, retrieve_job_evidence):
            with (
                self.subTest(module=module.__name__),
                patch.object(module.psycopg, "connect") as connect,
                patch.object(module, "register_vector") as register,
                patch.object(module, "SentenceTransformer") as transformer,
                patch.object(module, "Vector") as vector,
                redirect_stdout(io.StringIO()),
            ):
                model = transformer.return_value
                model.get_embedding_dimension.return_value = 384
                model.encode.return_value = np.zeros(384)
                connection = connect.return_value.__enter__.return_value
                cursor = connection.cursor.return_value.__enter__.return_value
                cursor.fetchall.return_value = []

                if module is grounded_explainer:
                    self.assertEqual(
                        module.retrieve_unique_job_evidence("python", "DATA", "Associate", 3),
                        [],
                    )
                else:
                    args = Namespace(query="python", family="DATA", level="Associate", top_k=3)
                    with patch.object(module, "parse_args", return_value=args):
                        module.main()

                connect.assert_called_once_with(TEST_DSN)
                register.assert_called_once_with(connection)
                query, parameters = cursor.execute.call_args.args
                self.assertIn("DISTINCT ON (job_link)", query)
                self.assertEqual(
                    parameters,
                    (vector.return_value, "DATA", "Associate", vector.return_value, 3),
                )

    def test_psycopg_embedding_writer_receives_connection_string(self):
        os.environ["DATABASE_URL"] = TEST_DSN
        with (
            patch.object(generate_job_embeddings, "SentenceTransformer") as transformer,
            patch.object(generate_job_embeddings.psycopg, "connect") as connect,
            redirect_stdout(io.StringIO()),
        ):
            transformer.return_value.get_sentence_embedding_dimension.return_value = 384
            connect.side_effect = RuntimeError("stop at mocked connection")
            with self.assertRaisesRegex(RuntimeError, "stop at mocked connection"):
                generate_job_embeddings.main()
        connect.assert_called_once_with(TEST_DSN)

    def test_psycopg2_cli_overrides_reach_driver_before_any_sql(self):
        os.environ["DATABASE_URL"] = TEST_DSN
        for module, key in (
            (import_linkedin_technology, "SENKU_DATABASE_URL"),
            (parse_linkedin_skills, "SENKU_DSN"),
        ):
            with (
                self.subTest(module=module.__name__),
                patch.dict(os.environ, {key: "dbname=script_test"}),
                patch.object(import_linkedin_technology, "FILES", {}),
                patch.object(module.psycopg2, "connect") as connect,
                redirect_stdout(io.StringIO()),
            ):
                connect.side_effect = RuntimeError("stop at mocked connection")
                with self.assertRaises(SystemExit) as stop:
                    module.main()
                self.assertEqual(stop.exception.code, 1)
                connect.assert_called_once_with("dbname=script_test")


if __name__ == "__main__":
    unittest.main()

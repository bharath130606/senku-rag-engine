import { Fragment } from "react";

function inline(text: string) {
  return text.split(/`([^`\n]+)`/).map((part, i) => i % 2 ? <code key={i}>{part}</code> : part);
}

const bullet = /^\s*[-*+]\s+(.+)/;
const numbered = /^\s*(\d{1,4})[.)]\s+(.+)/;
const fence = /^\s*```([\w+-]*)\s*$/;

export function TutorAnswer({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const start = i;
    if (!lines[i].trim()) {
      i++;
      continue;
    }
    if (fence.test(lines[i])) {
      const code = [];
      i++;
      while (i < lines.length && !fence.test(lines[i])) code.push(lines[i++]);
      i++;
      blocks.push(<pre key={start} tabIndex={0}><code>{code.join("\n")}</code></pre>);
    } else if (bullet.test(lines[i]) || numbered.test(lines[i])) {
      const ordered = lines[i].match(numbered);
      const pattern = ordered ? numbered : bullet;
      const items = [];
      while (i < lines.length) {
        const match = lines[i].match(pattern);
        if (!match) break;
        items.push(<li key={i++}>{inline(match[ordered ? 2 : 1])}</li>);
      }
      blocks.push(ordered ? <ol start={Number(ordered[1])} key={start}>{items}</ol> : <ul key={start}>{items}</ul>);
    } else {
      const paragraph = [lines[i++]];
      while (i < lines.length && lines[i].trim() && !fence.test(lines[i])
        && !bullet.test(lines[i]) && !numbered.test(lines[i])) paragraph.push(lines[i++]);
      blocks.push(<p key={start}>{paragraph.map((line, n) => <Fragment key={n}>{n > 0 && <br />}{inline(line)}</Fragment>)}</p>);
    }
  }
  return <div className="tutor-answer">{blocks}</div>;
}

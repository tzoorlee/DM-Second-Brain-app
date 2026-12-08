import WikiMarkdown from './WikiMarkdown';

const noLink = { resolveLink: () => undefined, onOpenLink: () => {} };

// What the AI writes in a chat or a summary. It often names pages not written yet, so
// wikilinks are shown as plain names. Its line breaks are kept: each line is a paragraph.
export default function ChatText({ text }: { text: string }) {
  const body = text.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\n(?=[^\s>])/g, '\n\n');
  return <WikiMarkdown body={body} title="" dmMode {...noLink} />;
}

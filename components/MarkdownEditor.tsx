import React, { useEffect, useRef, useState } from 'react';
import MDEditor, { commands, type ICommand } from '@uiw/react-md-editor/nohighlight';
import Markdown from 'react-markdown';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import { Image as ImageIcon, Loader2 } from 'lucide-react';
import { uploadImage } from '../supabase';
import '@uiw/react-md-editor/markdown-editor.css';
import './markdown.css';

// Keep in step with stravigo-website/src/components/markdownContent.tsx so the preview is accurate.
const tidy = (source: string) =>
  source
    .replace(/\r\n/g, '\n')
    .replace(/^(#{2,6})(?=[^\s#])/gm, '$1 ')
    .replace(/^(\s*)-(?=[A-Za-z])/gm, '$1- ');

const Preview: React.FC<{ source: string }> = ({ source }) => (
  <div className="md-preview">
    <Markdown
      remarkPlugins={[remarkGfm, remarkBreaks]}
      components={{
        h1: ({ children }) => <h2>{children}</h2>,
        a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>,
      }}
    >
      {tidy(source)}
    </Markdown>
  </div>
);

const heading = (level: 2 | 3, base: ICommand): ICommand => ({
  ...base,
  icon: <span className="font-bold">H{level}</span>,
  buttonProps: { 'aria-label': `Heading ${level}`, title: `Heading ${level}` },
});

interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  /** Lets the parent form block saving until images have finished uploading. */
  onUploadingChange?: (uploading: boolean) => void;
  placeholder?: string;
  height?: number;
}

const MarkdownEditor: React.FC<MarkdownEditorProps> = ({ value, onChange, onUploadingChange, placeholder, height = 480 }) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(0);

  // Uploads finish later, so always work from the newest text and handler.
  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };

  useEffect(() => {
    onUploadingChange?.(pending > 0);
  }, [pending]);

  // If the editor is closed mid-upload, drop the result so it can't land in the next item opened.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      onUploadingChange?.(false);
    };
  }, []);

  const setText = (next: string) => {
    latest.current.value = next;
    latest.current.onChange(next);
  };

  const addImages = async (files: File[]) => {
    const images = files.filter((file) => file.type.startsWith('image/'));
    if (images.length === 0) return;

    const textarea = wrapperRef.current?.querySelector('textarea');
    const text = latest.current.value;
    const start = textarea?.selectionStart ?? text.length;
    const end = textarea?.selectionEnd ?? start;

    const jobs = images.map((file) => ({
      file,
      alt: file.name.replace(/\.[^.]+$/, '').replace(/[-_[\]]+/g, ' ').trim() || 'image',
      placeholder: `![Uploading image ${Math.random().toString(36).slice(2, 8)}...]()`,
    }));

    setText(`${text.slice(0, start)}\n\n${jobs.map((job) => job.placeholder).join('\n\n')}\n\n${text.slice(end)}`);
    setPending((count) => count + jobs.length);

    await Promise.all(
      jobs.map(async (job) => {
        const { url, error } = await uploadImage(job.file);
        if (!mounted.current) return;
        // Function form: "$" in a file name must not be treated as a replacement pattern.
        setText(latest.current.value.replace(job.placeholder, () => (url ? `![${job.alt}](${url})` : '')));
        setPending((count) => count - 1);
        if (!url) alert(error || `Could not upload ${job.file.name}.`);
      })
    );
  };

  const imageCommand: ICommand = {
    name: 'upload-image',
    keyCommand: 'upload-image',
    buttonProps: { 'aria-label': 'Add image', title: 'Add image' },
    icon: <ImageIcon size={14} />,
    execute: () => fileInputRef.current?.click(),
  };

  return (
    <div
      ref={wrapperRef}
      className="md-editor"
      data-color-mode="dark"
      onPaste={(e) => {
        const files = Array.from(e.clipboardData.files) as File[];
        if (files.some((file) => file.type.startsWith('image/'))) {
          e.preventDefault();
          addImages(files);
        }
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files.length > 0) {
          e.preventDefault();
          addImages(Array.from(e.dataTransfer.files) as File[]);
        }
      }}
    >
      <MDEditor
        value={value}
        onChange={(next) => setText(next ?? '')}
        height={height}
        preview="live"
        textareaProps={{ placeholder, required: true, 'aria-label': 'Content' }}
        commands={[
          heading(2, commands.title2),
          heading(3, commands.title3),
          commands.divider,
          commands.bold,
          commands.italic,
          commands.strikethrough,
          commands.divider,
          commands.unorderedListCommand,
          commands.orderedListCommand,
          commands.quote,
          commands.divider,
          commands.link,
          imageCommand,
          commands.table,
          commands.hr,
        ]}
        components={{ preview: (source) => <Preview source={source} /> }}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          addImages(Array.from(e.target.files ?? []) as File[]);
          e.target.value = '';
        }}
      />
      <p className="mt-3 text-xs text-[#888] flex items-center gap-2">
        {pending > 0 ? (
          <><Loader2 size={12} className="animate-spin" /> Uploading image...</>
        ) : (
          'Use the toolbar to format. Add images with the image button, or paste or drag them in (max 5MB each).'
        )}
      </p>
    </div>
  );
};

export default MarkdownEditor;

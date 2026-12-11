import React, { useRef } from 'react';
import {
  Undo2,
  Redo2,
  Bold,
  Italic,
  Underline,
  AlignLeft,
  List,
  ListOrdered,
  Quote,
  Strikethrough,
  RemoveFormatting,
} from 'lucide-react';

interface RichTextEditorProps {
  onChange: (html: string, text: string) => void;
  placeholder?: string;
}

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  onChange,
  placeholder = 'Type Your Reply...',
}) => {
  const editorRef = useRef<HTMLDivElement>(null);

  const exec = (command: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false, value);
    if (editorRef.current) {
      onChange(editorRef.current.innerHTML, editorRef.current.innerText);
    }
  };

  return (
    <div className="rounded-xl bg-[#F4F5F7] p-4 border border-gray-100 flex flex-col min-h-[260px]">
      {/* Editable Body */}
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        data-placeholder={placeholder}
        onInput={() => {
          if (editorRef.current) {
            onChange(editorRef.current.innerHTML, editorRef.current.innerText);
          }
        }}
        className="editor-content flex-1 outline-none text-sm text-gray-800 leading-relaxed min-h-[180px]"
      />

      {/* Embedded White Pill Formatting Toolbar (matching Figma) */}
      <div className="mt-4 pt-2 flex items-center">
        <div className="inline-flex items-center gap-0.5 bg-white border border-gray-200 rounded-xl px-2 py-1 shadow-xs flex-wrap">
          <button
            type="button"
            onClick={() => exec('undo')}
            title="Undo"
            className="p-1.5 rounded text-gray-500 hover:text-gray-900 hover:bg-gray-100 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => exec('redo')}
            title="Redo"
            className="p-1.5 rounded text-gray-500 hover:text-gray-900 hover:bg-gray-100 cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <div className="w-px h-4 bg-gray-200 mx-1" />

          <button
            type="button"
            onClick={() => exec('formatBlock', 'H3')}
            title="Heading"
            className="px-1.5 py-1 rounded text-xs font-semibold text-gray-600 hover:text-gray-900 hover:bg-gray-100 cursor-pointer"
          >
            TT
          </button>

          <div className="w-px h-4 bg-gray-200 mx-1" />

          <button
            type="button"
            onClick={() => exec('bold')}
            title="Bold"
            className="p-1.5 rounded text-gray-600 hover:text-gray-900 hover:bg-gray-100 cursor-pointer"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => exec('italic')}
            title="Italic"
            className="p-1.5 rounded text-gray-600 hover:text-gray-900 hover:bg-gray-100 cursor-pointer"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => exec('underline')}
            title="Underline"
            className="p-1.5 rounded text-gray-600 hover:text-gray-900 hover:bg-gray-100 cursor-pointer"
          >
            <Underline className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => exec('strikeThrough')}
            title="Strikethrough"
            className="p-1.5 rounded text-gray-600 hover:text-gray-900 hover:bg-gray-100 cursor-pointer"
          >
            <Strikethrough className="w-3.5 h-3.5" />
          </button>

          <div className="w-px h-4 bg-gray-200 mx-1" />

          <button
            type="button"
            onClick={() => exec('justifyLeft')}
            title="Align Left"
            className="p-1.5 rounded text-gray-600 hover:text-gray-900 hover:bg-gray-100 cursor-pointer"
          >
            <AlignLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => exec('insertOrderedList')}
            title="Numbered List"
            className="p-1.5 rounded text-gray-600 hover:text-gray-900 hover:bg-gray-100 cursor-pointer"
          >
            <ListOrdered className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => exec('insertUnorderedList')}
            title="Bulleted List"
            className="p-1.5 rounded text-gray-600 hover:text-gray-900 hover:bg-gray-100 cursor-pointer"
          >
            <List className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => exec('formatBlock', 'BLOCKQUOTE')}
            title="Quote Callout"
            className="p-1.5 rounded text-gray-600 hover:text-gray-900 hover:bg-gray-100 cursor-pointer"
          >
            <Quote className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => exec('removeFormat')}
            title="Clear Formatting"
            className="p-1.5 rounded text-gray-600 hover:text-gray-900 hover:bg-gray-100 cursor-pointer"
          >
            <RemoveFormatting className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

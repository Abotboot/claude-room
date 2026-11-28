import type { ToolDetail } from '../../../src/shared/detail';
import { baseName } from '../../../src/shared/labels';
import { diffLines, type DiffOp } from './diff';

/** How a line is drawn on the monitor: diff ops, plain code, a shell line, or a separator/note. */
export type ScreenOp = DiffOp | 'code' | 'cmd' | 'gap' | 'note';

export interface ScreenLine {
  readonly op: ScreenOp;
  readonly text: string;
}

export interface Screen {
  readonly title: string;
  readonly subtitle: string;
  readonly lines: readonly ScreenLine[];
}

const NOTE: ScreenLine = { op: 'note', text: '… (cut short)' };
const GAP: ScreenLine = { op: 'gap', text: '⋯' };

const withNote = (lines: readonly ScreenLine[], truncated: boolean): ScreenLine[] =>
  truncated ? [...lines, NOTE] : [...lines];

/** Turn a tool detail into the lines the monitor types out. Pure, so it is unit tested. */
export function screenLines(d: ToolDetail): Screen {
  switch (d.kind) {
    case 'edit': {
      const lines = d.edits.flatMap((e, i) => [
        ...(i > 0 ? [GAP] : []),
        ...diffLines(e.oldText, e.newText),
      ]);
      return { title: baseName(d.file), subtitle: d.file, lines: withNote(lines, d.truncated) };
    }
    case 'write': {
      const lines = d.content.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
      return {
        title: baseName(d.file),
        subtitle: d.file,
        lines: withNote(
          lines.map((text) => ({ op: 'code' as const, text })),
          d.truncated,
        ),
      };
    }
    case 'bash': {
      const lines = d.command.split('\n').map((text, i) => ({
        op: 'cmd' as const,
        text: `${i === 0 ? '$' : ' '} ${text}`,
      }));
      return {
        title: d.description ?? 'Terminal',
        subtitle: 'shell command',
        lines: withNote(lines, d.truncated),
      };
    }
  }
}

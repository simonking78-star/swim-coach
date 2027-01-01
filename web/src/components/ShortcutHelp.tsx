import { Modal } from "./Modal";

// The "?" list (A-130). Shortcuts act only where the page has the thing they act on.
export function ShortcutHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Keyboard shortcuts">
      <dl className="kbd-list">
        <div><dt><kbd>/</kbd></dt><dd>Go to the search box</dd></div>
        <div><dt><kbd>n</kbd></dt><dd>New (plan, drill, term, timetable, account…)</dd></div>
        <div><dt><kbd>Esc</kbd></dt><dd>Close a dialog or menu, or leave the search box</dd></div>
        <div><dt><kbd>↑</kbd> <kbd>↓</kbd></dt><dd>Next or previous swimmer (Swimmers, on a wide screen with a swimmer open)</dd></div>
        <div className="kbd-wide"><dt><kbd>I</kbd> <kbd>O</kbd> <kbd>E</kbd> <kbd>P</kbd></dt><dd>Attendance tick list: In, Out, Excused, Part session</dd></div>
        <div className="kbd-wide"><dt><kbd>↑</kbd> <kbd>↓</kbd> or <kbd>J</kbd> <kbd>K</kbd></dt><dd>Move through the register</dd></div>
        <div><dt><kbd>?</kbd></dt><dd>Show this list</dd></div>
      </dl>
      <p className="dim small">Each works only where the page has the thing it acts on, such as a search box, a New button or the attendance register, and never while you're typing in a field. The register keys work with a mouse. Turn them off in Settings → This device.</p>
    </Modal>
  );
}

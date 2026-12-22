import Modal from './Modal.jsx';

export default function ConfirmDialog({ open, title, message, confirmLabel, onConfirm, onCancel }) {
  return (
    <Modal open={open} onClose={onCancel} title={title}>
      <p className="text-sm text-coal-200">{message}</p>
      <div className="mt-6 flex justify-end gap-3">
        <button className="btn btn-ghost-dark" onClick={onCancel} data-autofocus>Cancel</button>
        <button className="btn btn-danger" onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </Modal>
  );
}

import { useEffect, useState } from 'react';

import { Button, Field, Modal, Textarea } from './ui';

export function ReasonDialog({
  open,
  title,
  subtitle,
  confirmLabel = 'Confirmar',
  busy = false,
  maxLength = 500,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  confirmLabel?: string;
  busy?: boolean;
  maxLength?: number;
  onClose: () => void;
  onConfirm: (motivo: string) => void;
}) {
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (open) setReason('');
  }, [open]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button
            variant="danger"
            loading={busy}
            disabled={reason.trim().length < 3}
            onClick={() => onConfirm(reason.trim())}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <Field label="Motivo" required hint="Mínimo 3 caracteres. Quedará guardado en el historial.">
        <Textarea
          autoFocus
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Explica por qué se anula…"
          maxLength={maxLength}
        />
      </Field>
    </Modal>
  );
}

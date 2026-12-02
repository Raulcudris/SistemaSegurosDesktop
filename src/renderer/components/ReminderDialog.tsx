import { useEffect, useState } from 'react';

import type { Vencimiento } from '../../shared/types';
import { api } from '../lib/api';
import { dateLong } from '../lib/format';
import { buildReminderMessage, normalizeWhatsAppPhone, whatsAppUrl } from '../lib/vencimientos';
import { Icon } from './Icon';
import { useToast } from './Toast';
import { Button, Field, InfoNote, Modal, Textarea } from './ui';

async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  document.execCommand('copy');
  document.body.removeChild(area);
}

export function ReminderDialog({
  vencimiento,
  onClose,
  onChanged,
}: {
  vencimiento: Vencimiento | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (vencimiento) setMessage(buildReminderMessage(vencimiento));
  }, [vencimiento]);

  if (!vencimiento) return null;

  const phone = normalizeWhatsAppPhone(vencimiento.telefono);
  const url = whatsAppUrl(vencimiento, message);

  const copy = async () => {
    try {
      await copyText(message);
      toast.success('Mensaje copiado');
    } catch {
      toast.error('No se pudo copiar el mensaje');
    }
  };

  const openWhatsApp = () => {
    if (!url) {
      toast.error('El cliente no tiene un teléfono válido para WhatsApp');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const markContacted = async () => {
    setBusy(true);
    try {
      await api.alerts.markContacted(vencimiento.id);
      toast.success('Alerta marcada como contactada');
      onChanged();
      onClose();
    } catch (error) {
      toast.error('No se pudo actualizar la alerta', error instanceof Error ? error.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Recordatorio para ${vencimiento.clienteNombre}`}
      subtitle={`${vencimiento.tipoServicio} · ${
        vencimiento.diasRestantes < 0 ? 'venció' : 'vence'
      } el ${dateLong(vencimiento.fechaVencimiento)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cerrar
          </Button>
          <Button variant="secondary" icon="check" loading={busy} onClick={markContacted}>
            Marcar contactado
          </Button>
          <Button variant="primary" icon="message" onClick={openWhatsApp} disabled={!url}>
            Abrir WhatsApp
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 rounded-xl bg-slate-50 p-3.5 text-xs text-slate-600 sm:grid-cols-2">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">Cliente</p>
            <p className="mt-0.5 font-semibold text-slate-800">
              {vencimiento.clienteNombre}
              {vencimiento.clienteDocumento ? ` · ${vencimiento.clienteDocumento}` : ''}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">Vehículo</p>
            <p className="mt-0.5 font-semibold uppercase text-slate-800">{vencimiento.placa ?? 'Sin vehículo'}</p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">Teléfono</p>
            <p className="mt-0.5 flex items-center gap-1.5 font-semibold text-slate-800">
              <Icon name="message" size={13} className="text-emerald-600" />
              {vencimiento.telefono ?? 'Sin teléfono registrado'}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">Para WhatsApp</p>
            <p className="mt-0.5 font-semibold text-slate-800">{phone ? `+${phone}` : '—'}</p>
          </div>
        </div>

        {!phone ? (
          <InfoNote tone="warning" title="Falta un teléfono de contacto">
            Edita la alerta y agrega el número del cliente para abrir WhatsApp directamente. También puedes copiar el
            mensaje y enviarlo por otro medio.
          </InfoNote>
        ) : null}

        <Field label="Mensaje" hint="Puedes ajustarlo antes de enviarlo.">
          <Textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            className="min-h-[150px]"
            maxLength={1000}
          />
        </Field>

        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" icon="file" onClick={copy}>
            Copiar mensaje
          </Button>
          <Button variant="secondary" size="sm" icon="message" onClick={openWhatsApp} disabled={!url}>
            Abrir WhatsApp
          </Button>
        </div>
      </div>
    </Modal>
  );
}

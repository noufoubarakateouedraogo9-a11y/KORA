"use client";

import { useState, type FormEvent } from "react";
import { MessageSquareWarning, Send, ShieldAlert, X } from "lucide-react";
import { useApp } from "./AppProvider";
import { Spinner } from "./ui";

/**
 * Notification de restriction : le membre est informé et peut contester
 * en écrivant sa justification. L'administrateur peut ensuite réactiver le compte.
 */
export function ModerationNoticeModal() {
  const { user, refresh, notify } = useApp();
  const [open, setOpen] = useState(true);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  if (!user || user.moderationStatus === "active" || !open) return null;

  const banned = user.moderationStatus === "banned";

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    try {
      const response = await fetch("/api/moderation/appeal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: message.trim() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Envoi impossible");
      setSent(true);
      await refresh();
      notify("Contestation envoyée à la modération.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Envoi impossible", "error");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="modal-backdrop moderation-backdrop">
      <section className="moderation-modal" role="dialog" aria-modal="true" aria-label="Information de modération">
        <button className="icon-button modal-close" onClick={() => setOpen(false)} aria-label="Fermer">
          <X size={20} />
        </button>

        <span className="moderation-icon">
          <ShieldAlert size={26} />
        </span>
        <h2>{banned ? "Compte définitivement banni" : "Votre compte est restreint"}</h2>

        <p className="moderation-text">
          {banned
            ? "Suite à des signalements répétés, votre compte est définitivement banni de Kora. Vous pouvez toujours consulter l'application, mais ni publication, ni message ne sont possibles."
            : "Plusieurs signalements ont été confirmés par la modération. Vous pouvez toujours vous connecter et consulter les profils, mais vous ne pouvez plus publier ni envoyer de messages."}
        </p>

        {user.restrictionReason && <p className="moderation-reason">{user.restrictionReason}</p>}

        {banned ? (
          <button className="button button-outline button-full" onClick={() => setOpen(false)}>
            J&apos;ai compris
          </button>
        ) : sent || user.appealStatus === "pending" ? (
          <div className="moderation-sent">
            <strong>Contestation transmise</strong>
            <span>La modération de l&apos;agence examine votre justification et vous répondra.</span>
            <button className="button button-outline button-full" onClick={() => setOpen(false)}>
              Fermer
            </button>
          </div>
        ) : user.appealStatus === "rejected" ? (
          <div className="moderation-sent rejected">
            <strong>Contestation refusée</strong>
            <span>
              Votre justification n&apos;a pas été jugée recevable. Vous pouvez soumettre de
              nouveaux éléments ci-dessous.
            </span>
            <AppealForm
              message={message}
              setMessage={setMessage}
              sending={sending}
              onSubmit={submit}
            />
          </div>
        ) : (
          <AppealForm message={message} setMessage={setMessage} sending={sending} onSubmit={submit} />
        )}
      </section>
    </div>
  );
}

function AppealForm({
  message,
  setMessage,
  sending,
  onSubmit,
}: {
  message: string;
  setMessage: (value: string) => void;
  sending: boolean;
  onSubmit: (event: FormEvent) => void;
}) {
  return (
    <form className="moderation-appeal" onSubmit={onSubmit}>
      <div className="moderation-appeal-label">
        <MessageSquareWarning size={15} />
        <span>Contester : écrivez votre justification</span>
      </div>
      <textarea
        className="input"
        rows={4}
        maxLength={1500}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        placeholder="Expliquez votre situation (15 caractères minimum) : contexte, malentendu, preuves…"
        required
        minLength={15}
      />
      <button className="button button-primary button-full" disabled={sending}>
        {sending ? <Spinner size={16} /> : <Send size={15} />}
        Envoyer ma contestation
      </button>
    </form>
  );
}

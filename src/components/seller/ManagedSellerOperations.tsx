import { Button } from "@/components/ui/button";
import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  createSellerClaimLink,
  type ManagedImportSeller,
  revokeSellerClaimLink,
  getManagedInbox,
  replyManagedConversation,
  replyManagedInquiry,
} from "@/lib/seller-claims.functions";
type ImportAudit = {
  action: string;
  actor_id: string;
  target_id: string | null;
  created_at: string;
};

export function ClaimLinkResult({ url, onClose }: { url: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  return (
    <section className="rounded-2xl border border-primary/30 bg-primary/5 p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold">Seller claim link</h3>
        <button type="button" onClick={onClose} className="text-sm underline">
          Hide link
        </button>
      </div>
      <p className="my-2 text-sm text-muted-foreground">
        Send this private link to this seller in your existing conversation. It expires in 30 days.
        Replacing it invalidates the previous link.
      </p>
      <input
        readOnly
        value={url}
        aria-label="Seller claim link"
        className="h-10 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-xs"
      />
      <Button
        className="mt-3"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setError("");
          } catch {
            setError("Copy is unavailable here. Select and copy the link above.");
          }
        }}
      >
        {copied ? "Copied" : "Copy link"}
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-sm">
          {error}
        </p>
      )}
    </section>
  );
}

/** Compact actions live inside the imported seller's single expandable row. */
export function SellerClaimControls({
  seller,
  profile,
  name,
}: {
  seller?: ManagedImportSeller;
  profile: string;
  name: string;
}) {
  const create = useServerFn(createSellerClaimLink);
  const revoke = useServerFn(revokeSellerClaimLink);
  const client = useQueryClient();
  const [link, setLink] = useState("");
  const [confirm, setConfirm] = useState<"create" | "revoke" | null>(null);
  const [authorized, setAuthorized] = useState(false);
  const createMutation = useMutation({
    mutationFn: () => create({ data: { profile, displayName: name, authorized } }),
    onSuccess: (r) => {
      setLink(r.url);
      setConfirm(null);
      void client.invalidateQueries({ queryKey: ["managed-import-sellers"] });
    },
    onError: (e) => toast.error(e.message),
  });
  const revokeMutation = useMutation({
    mutationFn: () => revoke({ data: { sellerId: seller!.id } }),
    onSuccess: () => {
      setConfirm(null);
      setLink("");
      void client.invalidateQueries({ queryKey: ["managed-import-sellers"] });
      toast.success("Claim link revoked.");
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <div className="space-y-3">
      {seller?.status === "Claimed" ? (
        <p className="text-xs text-muted-foreground">
          Account claimed. Listings and messages belong to this seller.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setConfirm("create")}>
              {seller?.expiresAt ? "Replace claim link" : "Create claim link"}
            </Button>
            {seller?.status === "Unclaimed" && seller.expiresAt && (
              <Button variant="outline" size="sm" onClick={() => setConfirm("revoke")}>
                Revoke link
              </Button>
            )}
          </div>
          {confirm && (
            <div className="rounded-xl border border-border bg-background p-3 text-xs space-y-3">
              {confirm === "create" ? (
                <>
                  <p>
                    {seller?.expiresAt
                      ? "Replacing the link stops the previous link from working. "
                      : ""}
                    The new private link appears once for you to copy and share.
                  </p>
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={authorized}
                      onChange={(e) => setAuthorized(e.target.checked)}
                    />
                    This seller authorized Bluebird to import and manage their listings.
                  </label>
                </>
              ) : (
                <p>
                  The claim link will stop working. Listings, ownership and buyer messages stay
                  intact.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={
                    confirm === "create"
                      ? !authorized || createMutation.isPending
                      : revokeMutation.isPending
                  }
                  onClick={() =>
                    confirm === "create" ? createMutation.mutate() : revokeMutation.mutate()
                  }
                >
                  {confirm === "create" ? "Create private claim link" : "Confirm revoke"}
                </Button>
                <Button variant="outline" size="sm" onClick={() => setConfirm(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </>
      )}
      {link && <ClaimLinkResult url={link} onClose={() => setLink("")} />}
      {!!seller?.audit.length && (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground">Activity history</summary>
          <ul className="mt-2 space-y-1">
            {seller.audit.map((a: ImportAudit) => (
              <li key={`${a.action}-${a.created_at}`}>
                {a.action.replaceAll("_", " ")} · {new Date(a.created_at).toLocaleString()}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

type ManagedInboxSelection = { id: string; legacy: boolean };

export function ManagedSellerOperations() {
  const { user } = useAuth();
  if (!user) return null;
  return <ManagedSellerInbox key={user.id} userId={user.id} />;
}

function ManagedSellerInbox({ userId }: { userId: string }) {
  const fetch = useServerFn(getManagedInbox);
  const [active, setActive] = useState<ManagedInboxSelection | null>(null);
  const [query, setQuery] = useState("");
  const inbox = useQuery({
    queryKey: ["managed-seller-inbox", userId, "list"],
    queryFn: () => fetch({ data: {} }),
    refetchInterval: 10000,
  });
  const search = query.trim().toLowerCase();
  const threads = (inbox.data ?? []).filter((thread) =>
    `${thread.title} ${thread.sellerName}`.toLowerCase().includes(search),
  );
  return (
    <section
      aria-labelledby="managed-seller-inbox-heading"
      className="rounded-lg border border-border bg-card p-4"
    >
      <h2 id="managed-seller-inbox-heading" className="text-sm font-semibold">
        Managed seller inbox
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Reply to buyers on behalf of unclaimed sellers. After a seller claims their account, they
        manage their own conversations.
      </p>
      {inbox.isPending && (
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          Loading buyer conversations…
        </p>
      )}
      {inbox.isError && (
        <InboxRetry
          text={
            inbox.data
              ? "Could not refresh. Showing the last loaded conversations."
              : "Could not load buyer conversations."
          }
          busy={inbox.isFetching}
          onRetry={() => void inbox.refetch()}
        />
      )}
      {inbox.isSuccess && inbox.data.length === 0 && (
        <p className="mt-3 text-sm text-muted-foreground">
          No buyer conversations for unclaimed sellers yet.
        </p>
      )}
      {(Boolean(inbox.data?.length) || active) && (
        <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,220px)_minmax(0,1fr)]">
          <div className="min-w-0">
            <input
              type="search"
              aria-label="Search managed conversations"
              placeholder="Search seller or listing"
              className="field w-full"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <ul className="mt-2 max-h-96 space-y-1 overflow-y-auto">
              {threads.map((thread) => (
                <li key={`${thread.legacy}:${thread.id}`}>
                  <button
                    type="button"
                    aria-pressed={active?.id === thread.id && active.legacy === thread.legacy}
                    onClick={() => setActive({ id: thread.id, legacy: thread.legacy })}
                    className="w-full rounded-lg px-3 py-2 text-left text-sm break-words hover:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary aria-pressed:bg-secondary"
                  >
                    <strong className="block">{thread.title}</strong>
                    <span className="block text-xs text-muted-foreground">
                      {thread.sellerName}
                      {thread.legacy ? " · Inquiry" : ""}
                    </span>
                    <time
                      dateTime={thread.lastActivityAt}
                      className="block text-xs text-muted-foreground"
                    >
                      {new Date(thread.lastActivityAt).toLocaleDateString()}
                    </time>
                  </button>
                </li>
              ))}
            </ul>
            {search && threads.length === 0 && (
              <p className="mt-2 text-sm text-muted-foreground">
                No conversations match your search.
              </p>
            )}
          </div>
          {active ? (
            <ManagedInboxConversation
              key={`${active.legacy}:${active.id}`}
              selection={active}
              userId={userId}
              onConvert={(conversationId) =>
                setActive((current) =>
                  current?.legacy && current.id === active.id
                    ? { id: conversationId, legacy: false }
                    : current,
                )
              }
            />
          ) : (
            <p className="text-sm text-muted-foreground md:self-center">
              Select a conversation to read and reply.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function InboxRetry({ text, busy, onRetry }: { text: string; busy: boolean; onRetry: () => void }) {
  return (
    <p role="status" className="mt-3 flex flex-wrap items-baseline gap-x-2 text-sm">
      {text}
      <button
        type="button"
        className="underline disabled:text-muted-foreground"
        disabled={busy}
        onClick={onRetry}
      >
        {busy ? "Retrying…" : "Retry"}
      </button>
    </p>
  );
}

function ManagedInboxConversation({
  selection,
  userId,
  onConvert,
}: {
  selection: ManagedInboxSelection;
  userId: string;
  onConvert: (conversationId: string) => void;
}) {
  const fetch = useServerFn(getManagedInbox);
  const reply = useServerFn(replyManagedConversation);
  const replyInquiry = useServerFn(replyManagedInquiry);
  const client = useQueryClient();
  const [body, setBody] = useState("");
  const detail = useQuery({
    queryKey: ["managed-seller-inbox", userId, "thread", selection.id, selection.legacy],
    queryFn: async () => {
      const [thread] = await fetch({ data: { threadId: selection.id, legacy: selection.legacy } });
      return thread ?? null;
    },
    refetchInterval: 10000,
  });
  const send = useMutation({
    mutationFn: async (draft: string) => {
      if (selection.legacy) {
        return replyInquiry({ data: { inquiryId: selection.id, body: draft } });
      }
      await reply({ data: { conversationId: selection.id, body: draft } });
      return null;
    },
    onSuccess: (result) => {
      setBody("");
      if (result) onConvert(result.conversationId);
      void client.invalidateQueries({ queryKey: ["managed-seller-inbox", userId] });
      toast.success("Reply sent.");
    },
  });
  const thread = detail.data;
  return (
    <div className="min-w-0">
      {detail.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading conversation…
        </p>
      )}
      {detail.isError && (
        <InboxRetry
          text={
            thread
              ? "Could not refresh this conversation. Showing the last loaded messages."
              : "Could not load this conversation."
          }
          busy={detail.isFetching}
          onRetry={() => void detail.refetch()}
        />
      )}
      {detail.isSuccess && !thread && (
        <p className="text-sm text-muted-foreground">
          This conversation is no longer in the managed inbox.
        </p>
      )}
      {thread && (
        <>
          <h3 className="text-sm font-semibold break-words">{thread.title}</h3>
          <p className="text-xs text-muted-foreground break-words">{thread.sellerName}</p>
          <div className="my-3 max-h-96 space-y-3 overflow-y-auto">
            {thread.messages.map((message) => (
              <article key={message.id} className="rounded-lg bg-secondary p-3 text-sm">
                <p className="mb-1 text-xs font-semibold break-words">{message.label}</p>
                <p className="whitespace-pre-wrap break-words">{message.body}</p>
                {message.attachmentUrl && (
                  <a
                    className="mt-2 block underline"
                    href={message.attachmentUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open attachment
                  </a>
                )}
                <time
                  dateTime={message.createdAt}
                  className="mt-1 block text-xs text-muted-foreground"
                >
                  {new Date(message.createdAt).toLocaleString()}
                </time>
              </article>
            ))}
            {thread.messages.length === 0 && (
              <p className="text-sm text-muted-foreground">No messages in this conversation.</p>
            )}
          </div>
          {thread.canReply ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!send.isPending && body.trim()) send.mutate(body.trim());
              }}
            >
              <label className="text-sm break-words">
                Reply as Bluebird on behalf of {thread.sellerName}
                <textarea
                  required
                  maxLength={5000}
                  rows={3}
                  readOnly={send.isPending}
                  className="field mt-2 w-full"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                />
              </label>
              {send.isError && (
                <p role="alert" className="mt-2 text-sm text-destructive">
                  {send.error.message}
                </p>
              )}
              <Button
                type="submit"
                size="sm"
                className="mt-2"
                disabled={send.isPending || !body.trim()}
              >
                {send.isPending ? "Sending…" : "Send reply"}
              </Button>
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">
              Replies are unavailable for this conversation.
            </p>
          )}
        </>
      )}
    </div>
  );
}

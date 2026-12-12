import { useMemo, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, History, Plus, RefreshCw, ShieldOff, ShieldCheck } from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { accountsApi, ApiError, cardsApi, describeApiError, requestsApi } from "@/lib/api";
import type { Account, Card, CardType, Transaction } from "@/lib/types";
import { formatDate, formatDateTime, formatMoney, humanize } from "@/lib/utils";

function ActivityDialog({
  card,
  onOpenChange,
}: {
  card: Card | null;
  onOpenChange: (open: boolean) => void;
}) {
  const activity = useQuery({
    queryKey: ["cards", "activity", card?.id],
    queryFn: () => cardsApi.activity(card!.id, { page_size: 50 }),
    enabled: Boolean(card),
  });

  if (!card) return null;

  return (
    <Dialog
      open
      onOpenChange={onOpenChange}
      title={`${humanize(card.card_type)} card ${card.masked_card_number}`}
      description={`Settled against account ${card.account?.account_number ?? "—"}. Purchases and payments on that account appear here.`}
      size="lg"
      footer={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          Close
        </Button>
      }
    >
      <div className="overflow-hidden rounded-md border border-border">
        <Table>
          <caption className="sr-only">Card account activity</caption>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Date</TableHead>
              <TableHead>Reference</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Amount</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(activity.data?.items ?? []).map((transaction: Transaction) => (
              <TableRow key={transaction.id}>
                <TableCell className="text-xs">{formatDateTime(transaction.created_at)}</TableCell>
                <TableCell className="font-mono text-xs">{transaction.reference_id}</TableCell>
                <TableCell>
                  <StatusBadge value={transaction.type} />
                </TableCell>
                <TableCell>{formatMoney(transaction.amount)}</TableCell>
                <TableCell>
                  <StatusBadge value={transaction.status} />
                </TableCell>
              </TableRow>
            ))}
            {(activity.data?.items ?? []).length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-sm text-ink-tertiary">
                  {activity.isLoading ? "Loading activity…" : "No transactions on this account yet."}
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </div>
    </Dialog>
  );
}

function RequestCardDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [cardType, setCardType] = useState<CardType>("DEBIT");
  const [accountId, setAccountId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const accountsQuery = useQuery({
    queryKey: ["accounts", "card-options", user?.id],
    queryFn: () => accountsApi.list({ page_size: 100, status: "ACTIVE" }),
    enabled: open,
  });

  const accounts = useMemo<Account[]>(
    () =>
      (accountsQuery.data?.items ?? []).filter(
        (account) => !user || account.user_id === user.id,
      ),
    [accountsQuery.data, user],
  );

  async function handleSubmit() {
    const selected = accountId || accounts[0]?.id;
    if (!selected) {
      setError("Open an active account before requesting a card.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await requestsApi.card({ card_type: cardType, account_id: selected });
      toast({
        title: "Card request submitted",
        description: `${created.reference_id} is waiting for approval.`,
        variant: "success",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["requests"] }),
        queryClient.invalidateQueries({ queryKey: ["cards"] }),
      ]);
      onOpenChange(false);
    } catch (caught) {
      setError(caught instanceof ApiError ? describeApiError(caught) : "Request failed.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Request a card"
      description="An officer approves the request, then the card is issued against the selected account."
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} loading={saving}>
            Request card
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-space-7">
        {error ? (
          <Alert variant="error" title="Request not submitted">
            {error}
          </Alert>
        ) : null}

        <div className="flex flex-col gap-space-4">
          <Label htmlFor="card-type">Card type</Label>
          <Select
            id="card-type"
            value={cardType}
            onChange={(event) => setCardType(event.target.value as CardType)}
          >
            <option value="DEBIT">Debit card</option>
            <option value="CREDIT">Credit card</option>
          </Select>
        </div>

        <div className="flex flex-col gap-space-4">
          <Label htmlFor="card-account">Linked account</Label>
          <Select
            id="card-account"
            value={accountId || accounts[0]?.id || ""}
            onChange={(event) => setAccountId(event.target.value)}
            disabled={accounts.length === 0}
          >
            {accounts.length === 0 ? <option value="">No active accounts</option> : null}
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.account_number} · {formatMoney(account.balance)}
              </option>
            ))}
          </Select>
        </div>

        <p className="text-xs leading-relaxed text-ink-tertiary">
          Only the masked card number is stored. Full card numbers, CVV codes, and PINs never
          enter the system.
        </p>
      </div>
    </Dialog>
  );
}

function CardActions({ card }: { card: Card }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [activityCard, setActivityCard] = useState<Card | null>(null);

  const block = card.status === "ACTIVE";
  const actionable = block || card.status === "BLOCKED";

  async function submitStateChange() {
    setBusy(true);
    try {
      const created = await requestsApi.cardState(card.id, block);
      toast({
        title: block ? "Block request submitted" : "Unblock request submitted",
        description: `${created.reference_id} is waiting for approval.`,
        variant: "success",
      });
      await queryClient.invalidateQueries({ queryKey: ["requests"] });
    } catch (caught) {
      toast({
        title: "Request failed",
        description: caught instanceof ApiError ? describeApiError(caught) : "Try again later.",
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap justify-end gap-space-3">
      <Button size="sm" variant="ghost" onClick={() => setActivityCard(card)}>
        <History aria-hidden="true" className="size-3.5" />
        Activity
      </Button>
      {actionable ? (
        <Button
          size="sm"
          variant={block ? "outline" : "success"}
          onClick={submitStateChange}
          loading={busy}
        >
          {block ? (
            <ShieldOff aria-hidden="true" className="size-3.5" />
          ) : (
            <ShieldCheck aria-hidden="true" className="size-3.5" />
          )}
          {block ? "Request block" : "Request unblock"}
        </Button>
      ) : null}
      <ActivityDialog
        card={activityCard}
        onOpenChange={(open) => {
          if (!open) setActivityCard(null);
        }}
      />
    </div>
  );
}

export default function CardsPage() {
  const { user } = useAuth();
  const [requestOpen, setRequestOpen] = useState(false);
  const isConsumer = user?.role === "CONSUMER";

  const cardsQuery = useQuery({
    queryKey: ["cards"],
    queryFn: () => cardsApi.list({ page_size: 50 }),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Cards"
        title="My cards"
        description={
          isConsumer
            ? "Request debit or credit cards, block a lost card, and review the account activity behind each card. Every change goes through an officer approval."
            : "Cards issued to your customers. Consumers request issuance, blocking, and unblocking from their dashboard and officers approve the request."
        }
        actions={
          <div className="flex flex-wrap items-center gap-space-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => cardsQuery.refetch()}
              loading={cardsQuery.isFetching}
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Refresh
            </Button>
            {isConsumer ? (
              <Button size="sm" onClick={() => setRequestOpen(true)}>
                <Plus aria-hidden="true" className="size-4" />
                Request a card
              </Button>
            ) : null}
          </div>
        }
      />

      {cardsQuery.isError ? (
        <Alert variant="error" title="Cards unavailable">
          The card list could not be loaded. Refresh the page to try again.
        </Alert>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <Table>
            <caption className="sr-only">Cards</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Card</TableHead>
                {!isConsumer ? <TableHead>Customer</TableHead> : null}
                <TableHead>Type</TableHead>
                <TableHead>Linked account</TableHead>
                <TableHead>Expiry</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(cardsQuery.data?.items ?? []).map((card: Card) => (
                <TableRow key={card.id}>
                  <TableCell>
                    <div className="flex items-center gap-space-4">
                      <CreditCard aria-hidden="true" className="size-4 text-brand-accent" />
                      <span className="font-mono text-xs">{card.masked_card_number}</span>
                    </div>
                  </TableCell>
                  {!isConsumer ? (
                    <TableCell className="text-sm">{card.consumer?.full_name ?? "—"}</TableCell>
                  ) : null}
                  <TableCell>
                    <StatusBadge value={card.card_type} />
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {card.account?.account_number ?? "—"}
                  </TableCell>
                  <TableCell className="text-xs">{formatDate(card.expiry_date)}</TableCell>
                  <TableCell>
                    <StatusBadge value={card.status} />
                  </TableCell>
                  <TableCell>
                    {isConsumer ? (
                      <CardActions card={card} />
                    ) : (
                      <span className="text-xs text-ink-tertiary">Requested by customer</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {(cardsQuery.data?.items ?? []).length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={isConsumer ? 6 : 7}
                    className="text-center text-sm text-ink-tertiary"
                  >
                    {cardsQuery.isLoading ? "Loading cards…" : "No cards issued yet."}
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      )}

      {isConsumer ? (
        <RequestCardDialog open={requestOpen} onOpenChange={setRequestOpen} />
      ) : null}
    </div>
  );
}

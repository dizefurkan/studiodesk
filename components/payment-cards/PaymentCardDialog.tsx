"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { useServerAction } from "@/hooks/useServerAction";
import {
  createPaymentCard,
  updatePaymentCard,
  type PaymentCard,
  type PaymentCardInput,
} from "@/lib/actions/payment-cards.actions";
import { useOrganizationPrefs } from "@/lib/context/OrganizationPrefsContext";

const makeSchema = (t: (key: string) => string) =>
  z.object({
    name: z.string().trim().min(2, t("nameMin")),
    visitFee: z
      .number({ invalid_type_error: t("feeInvalid") })
      .min(0, t("feeInvalid")),
  });

/**
 * Create or edit a payment card (a partner card students scan on every visit) with the
 * terms of the studio's contract with the card company.
 */
export function PaymentCardDialog({
  open,
  onOpenChange,
  card,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Editing this card; omitted when creating */
  card?: PaymentCard;
}) {
  const t = useTranslations("paymentCards");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{card ? t("editTitle") : t("addTitle")}</DialogTitle>
          <DialogDescription>{t("dialogDescription")}</DialogDescription>
        </DialogHeader>
        {/* Mounted only while open, so the fields start from the card being edited every time */}
        <PaymentCardForm card={card} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function PaymentCardForm({
  card,
  onClose,
}: {
  card?: PaymentCard;
  onClose: () => void;
}) {
  const t = useTranslations("paymentCards");
  const { currency } = useOrganizationPrefs();
  const { pending, run } = useServerAction();

  const [name, setName] = useState(card?.name ?? "");
  const [fee, setFee] = useState(card ? String(card.visit_fee) : "");
  const [countAbsent, setCountAbsent] = useState(
    card?.count_scanned_absent ?? false
  );
  const [settlementMode, setSettlementMode] = useState<
    PaymentCardInput["settlementMode"]
  >((card?.settlement_mode as PaymentCardInput["settlementMode"]) ?? "instant");
  const [earningsTiming, setEarningsTiming] = useState<
    PaymentCardInput["earningsTiming"]
  >((card?.earnings_timing as PaymentCardInput["earningsTiming"]) ?? "visit");
  const [errors, setErrors] = useState<{ name?: string; visitFee?: string }>(
    {}
  );

  const submit = () => {
    const parsed = makeSchema(t).safeParse({
      name,
      visitFee: fee === "" ? Number.NaN : Number(fee),
    });
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      setErrors({ name: flat.name?.[0], visitFee: flat.visitFee?.[0] });
      return;
    }
    const input: PaymentCardInput = {
      name: parsed.data.name,
      visitFee: parsed.data.visitFee,
      countScannedAbsent: countAbsent,
      settlementMode,
      earningsTiming,
    };
    run(
      () =>
        card ? updatePaymentCard(card.id, input) : createPaymentCard(input),
      {
        success: card ? t("updated") : t("created"),
        onSuccess: onClose,
      }
    );
  };

  return (
    <>
      <FieldGroup>
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="card-name">{t("name")}</FieldLabel>
          <Input
            id="card-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("namePlaceholder")}
            aria-invalid={!!errors.name}
          />
          {errors.name && <FieldError>{errors.name}</FieldError>}
        </Field>

        <Field data-invalid={!!errors.visitFee}>
          <FieldLabel htmlFor="card-fee">
            {t("visitFee", { currency })}
          </FieldLabel>
          <Input
            id="card-fee"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={fee}
            onChange={(e) => setFee(e.target.value)}
            className="w-40"
            aria-invalid={!!errors.visitFee}
          />
          <FieldDescription>{t("visitFeeHint")}</FieldDescription>
          {errors.visitFee && <FieldError>{errors.visitFee}</FieldError>}
        </Field>

        <Field orientation="horizontal">
          <FieldContent>
            <FieldLabel htmlFor="card-absent">
              {t("countScannedAbsent")}
            </FieldLabel>
            <FieldDescription>{t("countScannedAbsentHint")}</FieldDescription>
          </FieldContent>
          <Switch
            id="card-absent"
            checked={countAbsent}
            onCheckedChange={setCountAbsent}
          />
        </Field>

        <Field>
          <FieldTitle>{t("settlement")}</FieldTitle>
          <RadioGroup
            value={settlementMode}
            onValueChange={(v) =>
              setSettlementMode(v as PaymentCardInput["settlementMode"])
            }
            className="gap-2"
          >
            <FieldLabel htmlFor="settlement-instant">
              <Field orientation="horizontal">
                <FieldContent>
                  <FieldTitle>{t("settlementInstant")}</FieldTitle>
                  <FieldDescription>
                    {t("settlementInstantHint")}
                  </FieldDescription>
                </FieldContent>
                <RadioGroupItem value="instant" id="settlement-instant" />
              </Field>
            </FieldLabel>
            <FieldLabel htmlFor="settlement-periodic">
              <Field orientation="horizontal" data-disabled>
                <FieldContent>
                  <FieldTitle>{t("settlementPeriodic")}</FieldTitle>
                  <FieldDescription>
                    {t("settlementPeriodicHint")}
                  </FieldDescription>
                </FieldContent>
                <RadioGroupItem
                  value="periodic"
                  id="settlement-periodic"
                  disabled
                />
              </Field>
            </FieldLabel>
          </RadioGroup>
        </Field>

        <Field>
          <FieldTitle>{t("earnings")}</FieldTitle>
          <RadioGroup
            value={earningsTiming}
            onValueChange={(v) =>
              setEarningsTiming(v as PaymentCardInput["earningsTiming"])
            }
            className="gap-2"
          >
            <FieldLabel htmlFor="earnings-visit">
              <Field orientation="horizontal">
                <FieldContent>
                  <FieldTitle>{t("earningsVisit")}</FieldTitle>
                  <FieldDescription>{t("earningsVisitHint")}</FieldDescription>
                </FieldContent>
                <RadioGroupItem value="visit" id="earnings-visit" />
              </Field>
            </FieldLabel>
            <FieldLabel htmlFor="earnings-collection">
              <Field orientation="horizontal" data-disabled>
                <FieldContent>
                  <FieldTitle>{t("earningsCollection")}</FieldTitle>
                  <FieldDescription>
                    {t("earningsCollectionHint")}
                  </FieldDescription>
                </FieldContent>
                <RadioGroupItem
                  value="collection"
                  id="earnings-collection"
                  disabled
                />
              </Field>
            </FieldLabel>
          </RadioGroup>
        </Field>
      </FieldGroup>

      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={pending}>
          {t("cancel")}
        </Button>
        <Button onClick={submit} disabled={pending}>
          {pending && <Spinner />} {t("save")}
        </Button>
      </DialogFooter>
    </>
  );
}

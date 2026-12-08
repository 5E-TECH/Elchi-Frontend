// dizayn-v2: superadmin-payments-main-cashbox-fill-dialog, admin-payments-cashbox-form-dialog, manager-payments-cashbox-form-dialog, superadmin-payments-main-cashbox-expense-receipt-dialog, superadmin-payments-main-cashbox-expense-receipt-confirm, admin-payments-cashbox-form-dialog-receipt, manager-payments-cashbox-form-dialog-receipt, superadmin-balance-entry-dialog-salary
import { memo, useEffect, useId, useMemo, useRef, type ReactNode } from "react";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import * as yup from "yup";
import { Banknote, Check, CreditCard, Minus, Plus, type LucideIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import i18n from "../../../i18n";
import { SALARY_LEDGER_CATEGORY, useExpenseCategories } from "../../../entities/expense-category";
import { CURRENCY_LABEL, resolveMoneyLanguage } from "../../../shared/lib/formatMoney";
import {
    Badge,
    Button,
    buttonClasses,
    Dialog,
    Field,
    SegmentedControl,
    Select,
    TextInput,
    useConfirm,
    type SelectOption,
} from "../../../shared/ui/primitives";
import { parseAmountInput } from "./lib/amountInput";
import { CashboxCardSelectField } from "./cashboxCards/CashboxCardPicker";
import InlineAlert from "./InlineAlert";
import { useCashboxCardPicker } from "./cashboxCards/useCashboxCardPicker";
import ReceiptField, { ReceiptAttachedValue } from "./receipt/ReceiptField";
import { useReceiptField } from "./receipt/useReceiptField";

/**
 * «KASSANI TO'LDIRISH» / «KASSADAN XARAJAT» OYNASI — asosiy kassa (dizayn v2, maketlar
 * `superadmin-payments-main-cashbox-fill-dialog`, `admin-payments-cashbox-form-dialog`,
 * `manager-payments-cashbox-form-dialog`).
 *
 * `Dialog` md (telefonda pastki varaqa): ikonka Plus/Minus, sarlavha + «Kirim/Chiqim operatsiyasi · Asosiy kassa»;
 * «Summa *» (katta maydon, mingliklar bilan, o'ngda «so'm»), «To'lov turi *» segment (Naqd · Karta (Click)),
 * chiqimda «Xarajat kategoriyasi *», «Izoh» (to'ldirishda «Izoh *», chiqimda «Izoh (ixtiyoriy)»); pastda
 * «Bekor qilish» / «Kirimni saqlash» | «Xarajatni saqlash».
 *
 * Validatsiya (yup): summa majburiy va > 0, `requireType` / `requireComment` (izoh `trim` bilan), chiqimda
 * kategoriya majburiy. Xato matnlari maydon ostida — saqlash bosilganda (maketdagi «Izoh majburiy — …» holati).
 *
 * Pul harakati — TASDIQ bilan: «saqlash» → `useConfirm` (summa + to'lov turi, «Kassa», «Kategoriya», «Izoh») →
 * faqat «Tasdiqlash» dan keyin `onSubmit({ amount, type?, comment?, expense_category_id? })`; bo'sh izoh
 * (`trim`) payload'ga umuman kirmaydi. Ikki marta yuborish yo'q: tasdiq ochiq yoki so'rov ketayotganda qayta bosish
 * e'tiborsiz (ref qulf), `isLoading` da tugma yuklanishda va oyna yopilmaydi.
 *
 * «Xarajat kategoriyasi» (Elchi Pochta №1; maketda yo'q — `route-map.json` izohi, eng yaqini shu oynaning
 * `Select` maydonlari, taxta `tizim-states-forms` 03) — FAQAT `variant="spend"`: MAJBURIY (ega 2026-10-22:
 * xarajat kategoriya orqali, izoh ixtiyoriy; backend ham kategoriyasiz `spend` ni 400 bilan rad etadi), qidiruvli
 * `Select` (`GET finance/cashbox/expense-categories`, faol kategoriyalar `sort_order` bo'yicha, ostida «Nimalar
 * kiradi»), payload'ga `expense_category_id`. To'ldirish oynasida maydon ham, so'rov ham yo'q (backend `fill` bu
 * maydonni 400 bilan rad etadi). Ro'yxat yuklanmasa (ostida sabab va «Qayta urinish») yoki faol kategoriya yo'q
 * bo'lsa (superadminda — «Xarajat kategoriyalari» havolasi: Ops vositalaridagi sozlama tabiga o'tadi,
 * `manageCategoriesTo`) maydon o'chiq va
 * «Xarajatni saqlash» bloklanadi; tanlangan kategoriya ro'yxatdan yo'qolsa (o'chirilgan) qiymat tozalanadi va
 * qaytadan tanlash so'raladi.
 *
 * «Chek rasmi» (QlLf33Ma) — FAQAT `variant="spend"` va FAQAT «Karta (Click)» tanlanganda (BE-C, 2026-11-10: naqd
 * chiqimda chek yo'q), kategoriya va izoh orasida (`receipt/ReceiptField`, sozlama
 * `manual_expense`): rasm yoqiq — maydon majburiy, rasmsiz forma yuborilmaydi; o'chiq — maydon va tasdiqdagi «Chek»
 * qatori yo'q. Naqdda maydon yo'q va `receipt_id` yuborilmaydi (rasm yoqiq bo'lsa ham).
 * Yuklanayotganda «Xarajatni saqlash» o'chiq. Payload'ga `receipt_id`; tasdiqda «Chek: Biriktirildi».
 * Operatsiya `RECEIPT_*` bilan rad etilsa `onSubmit` `{ receiptError }` qaytaradi — xato maydon ostida, oyna ochiq.
 *
 * «Qaysi kartaga / kartadan» (cards1111b, `withCards`) — «Karta (Click)» tanlanganda, kassada nomli faol karta bo'lsa
 * (`cashboxCards/CashboxCardPicker`): sukut — Asosiy karta; nomli karta tanlansa payload'ga `card_id` (Asosiy —
 * yuborilmaydi), tasdiqda «Karta» qatori. Naqdga qaytilsa tanlov yuborilmaydi.
 *
 * «Maosh» kategoriyasi (ega 2026-12-07, maket `superadmin-balance-entry-dialog-salary`): tanlangan kategoriyaning
 * `ledgerCategory` si `salary` bo'lsa — maydon ostida «Maosh bu oynada to'lanmaydi» va «Maosh to'lash» tugmasi
 * (`onSalaryCategory`: bu oyna yopiladi, «Maosh to'lash» oynasi ochiladi); «Xarajatni saqlash» bloklanadi (backend
 * ham maosh kategoriyasidagi xarajatni 400 bilan rad etadi — maosh xodim hisobidan ayrilishi kerak).
 */

interface CashboxFormValues {
    amount: string;
    type: string;
    comment: string;
    /** Faqat `spend`: tanlangan kategoriya ID si yoki `""`. */
    expenseCategoryId: string;
    /** cards1111b — «Karta (Click)» da tanlangan karta ID si; `""` — Asosiy karta. */
    cardId: string;
}

export type CashboxFormPayload = {
    amount: number;
    type?: string;
    /** Faqat bo'sh bo'lmasa (`trim`); chiqimda ixtiyoriy. */
    comment?: string;
    /** Faqat `spend` (raqamli satr ID) — chiqimda majburiy. */
    expense_category_id?: string;
    /** Faqat `spend`, chek biriktirilgan bo'lsa (QlLf33Ma). */
    receipt_id?: string;
    /** cards1111b — faqat `click` va NOMLI karta tanlanganda (Asosiy karta — yuborilmaydi). */
    card_id?: string;
};

/** `onSubmit` natijasi: chek xatosi bo'lsa oyna ochiq qoladi, xato maydon ostida chiqadi. */
export type CashboxFormResult = { receiptError?: unknown } | void;

interface CashboxFormPopupProps {
    isOpen: boolean;
    onClose: () => void;
    title: string;
    /** Sarlavha ostidagi izoh (`subtitle` berilmasa). */
    description: string;
    /** Eski (v1) — e'tiborsiz: ikonka `variant` dan. */
    icon?: ReactNode;
    /** Eski (v1) — e'tiborsiz. */
    accentColor?: string;
    submitLabel: string;
    /** Eski (v1) — e'tiborsiz: ikonka `variant` dan. */
    submitIcon?: ReactNode;
    sourceTypes?: { id: string | number; name: string }[];
    typeLabel?: string;
    /** Eski (v1) — segmentda bo'sh matn yo'q. */
    typePlaceholder?: string;
    requireType?: boolean;
    requireComment?: boolean;
    isLoading?: boolean;
    /** Tasdiqdan KEYIN chaqiriladi. */
    onSubmit: (data: CashboxFormPayload) => CashboxFormResult | Promise<CashboxFormResult>;
    /** `fill` — kirim (Plus), `spend` — chiqim (Minus). */
    variant?: "fill" | "spend";
    subtitle?: string;
    commentPlaceholder?: string;
    commentRequiredMessage?: string;
    typeRequiredMessage?: string;
    /** Faqat `spend`: kategoriya tanlanmasa chiqadigan xato (sukut — «Xarajat kategoriyasini tanlang»). */
    categoryRequiredMessage?: string;
    /**
     * Faqat `spend`, kategoriyalarni boshqara oladigan rol (superadmin): faol kategoriya yo'q bo'lsa maydon ostida
     * «Xarajat kategoriyalari» havolasi shu manzilga olib boradi (Ops → «Xarajat kategoriyalari» tabi; sozlama
     * kassada emas — oyna yopiladi, sahifa almashadi).
     */
    manageCategoriesTo?: string;
    /** Berilsa — yuborishdan oldin tasdiq oynasi (pul harakati — majburiy). */
    confirm?: { title: string; cashboxLabel: string };
    /** cards1111b — «Karta (Click)» da kassa kartasini tanlash (BeePost kabi). */
    withCards?: boolean;
    /** Kartalar qoldig'i ko'rinadimi (kassa sahifasidagi «yashirish»). */
    balanceVisible?: boolean;
    /**
     * Faqat `spend`: «Maosh» kategoriyasi (`ledgerCategory === "salary"`) tanlanganda ogohlantirishdagi «Maosh to'lash»
     * tugmasi — oyna yopiladi va chaqiruvchi maosh oynasini ochadi. Berilmasa tugma chizilmaydi (saqlash baribir bloklanadi).
     */
    onSalaryCategory?: () => void;
}

const TYPE_ICON: Record<string, LucideIcon> = { cash: Banknote, click: CreditCard };

const CashboxFormPopup = ({
    isOpen,
    onClose,
    title,
    description,
    submitLabel,
    sourceTypes = [],
    typeLabel,
    requireType = false,
    requireComment = false,
    isLoading = false,
    onSubmit,
    variant = "fill",
    subtitle,
    commentPlaceholder,
    commentRequiredMessage,
    typeRequiredMessage,
    categoryRequiredMessage,
    manageCategoriesTo,
    confirm: confirmCopy,
    withCards = false,
    balanceVisible = true,
    onSalaryCategory,
}: CashboxFormPopupProps) => {
    const { t, i18n: i18nInstance } = useTranslation("payments");
    const language = resolveMoneyLanguage(i18nInstance.resolvedLanguage ?? i18nInstance.language);
    const confirm = useConfirm();
    const fieldId = useId();
    // Tasdiq ochiq yoki so'rov ketmoqda — ikkinchi «saqlash» e'tiborsiz.
    const submittingRef = useRef(false);
    // Xarajat kategoriyasi — faqat chiqimda (va u yerda majburiy).
    const withCategory = variant === "spend";

    // Xato matnlari chaqiruvchidan (maketdagi izoh matni) yoki eski kalitlar.
    const cashboxFormSchema: yup.ObjectSchema<CashboxFormValues> = yup.object({
        amount: yup
            .string()
            .required(i18n.t("payments:amountRequired"))
            .test("positive-number", i18n.t("payments:amountPositiveValidation"), (value) => {
                return parseAmountInput(value) > 0;
            }),
        type: requireType
            ? yup.string().required(typeRequiredMessage ?? i18n.t("payments:paymentTypeRequired"))
            : yup.string().defined(),
        comment: requireComment
            ? yup.string().trim().required(commentRequiredMessage ?? i18n.t("payments:commentRequired"))
            : yup.string().defined(),
        expenseCategoryId: withCategory
            ? yup
                  .string()
                  .required(categoryRequiredMessage ?? i18n.t("payments:v2MainCashbox.form.categoryRequired"))
            : yup.string().defined(),
        cardId: yup.string().defined(),
    });

    const {
        control,
        handleSubmit,
        reset,
        setValue,
        setFocus,
        watch,
        formState: { errors },
    } = useForm<CashboxFormValues>({
        defaultValues: {
            amount: "",
            type: "",
            comment: "",
            expenseCategoryId: "",
            cardId: "",
        },
        resolver: yupResolver(cashboxFormSchema) as Resolver<CashboxFormValues>,
    });

    const hasTypeOptions = sourceTypes.length > 0;
    // ── Karta (cards1111b) — ro'yxat oyna ochilganda o'qiladi (Click tanlanguncha tayyor bo'lsin) ──────────────
    const cardPicker = useCashboxCardPicker({ enabled: isOpen && withCards });
    const selectedType = watch("type");
    const showCards = withCards && selectedType === "click" && cardPicker.available;
    // Chek rasmi — faqat chiqimda va faqat «Karta (Click)» da (BE-C, ega 2026-11-10: naqd chiqimda chek yo'q, backend
    // naqd + `receipt_id` ni 400 `RECEIPT_NOT_APPLICABLE` bilan rad etadi). Kirimda maydon ham, sozlama so'rovi ham
    // yo'q. Sozlama oyna ochilganda o'qiladi (Karta tanlanganda maydon skeletsiz chiqadi); Naqdga qaytilsa qoralama
    // saqlanadi, lekin `receipt_id` yuborilmaydi va rasm talab qilinmaydi.
    const receipt = useReceiptField({
        kind: withCategory ? "manual_expense" : null,
        active: isOpen && selectedType === "click",
        prefetch: isOpen,
    });
    const { reset: resetReceipt } = receipt;
    const busy = isLoading;
    /** Rasm yuklanmoqda yoki sozlama o'qilmoqda — saqlash kutadi. */
    const receiptBusy = receipt.busy;

    // ── Xarajat kategoriyasi (faqat chiqim) ─────────────────────────────────────
    const categoriesQuery = useExpenseCategories({ enabled: isOpen && withCategory });
    const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);
    const categoryOptions = useMemo<SelectOption[]>(
        () =>
            categories.map((category) => ({
                value: category.id,
                label: category.name,
                description: category.description ?? undefined,
                searchText: category.description ?? undefined,
            })),
        [categories],
    );
    const selectedCategoryId = watch("expenseCategoryId");
    const selectedCategory = categories.find((category) => category.id === selectedCategoryId) ?? null;
    const categoriesLoaded = categoriesQuery.isSuccess;
    // Tanlab bo'lmaydi: ro'yxat umuman yuklanmadi (keshda eski ro'yxat bo'lsa — u ishlatiladi) yoki faol kategoriya
    // yo'q. Kategoriya majburiy bo'lgani uchun bu holatda «Xarajatni saqlash» bloklanadi.
    const categoriesFailed = withCategory && categoriesQuery.isError && categories.length === 0;
    const categoriesEmpty = withCategory && categoriesLoaded && categories.length === 0;
    const categoriesUnavailable = categoriesFailed || categoriesEmpty;
    // «Maosh» kategoriyasi — xarajat sifatida yozilmaydi: maosh «Maosh to'lash» oynasidan (xodim hisobidan).
    const salaryCategory = withCategory && selectedCategory?.ledgerCategory === SALARY_LEDGER_CATEGORY;
    const salaryNoticeId = `${fieldId}-salary`;
    // Tanlangan kategoriya yangilangan ro'yxatda yo'q (boshqa superadmin o'chirgan, «Kassadan xarajat» 400 dan
    // keyin ro'yxat qayta o'qildi) — eskirgan ID qayta yuborilmasin.
    useEffect(() => {
        if (selectedCategoryId && categoriesLoaded && !selectedCategory) {
            setValue("expenseCategoryId", "");
        }
    }, [categoriesLoaded, selectedCategory, selectedCategoryId, setValue]);

    const handleClose = () => {
        if (busy) return;
        reset();
        resetReceipt();
        onClose();
    };

    useEffect(() => {
        if (!isOpen) {
            reset();
            resetReceipt();
        }
    }, [isOpen, reset, resetReceipt]);

    const typeName = (value?: string) =>
        sourceTypes.find((item) => String(item.id) === value)?.name ?? value ?? "";

    const submitForm = async (values: CashboxFormValues) => {
        if (submittingRef.current || busy || receiptBusy) return;
        if (salaryCategory) return;
        if (!receipt.validate()) return;
        // Chiqim nomli kartadan, kartada yetmaydi — xato maydon ostida turibdi: tasdiq ochilmaydi (cards1111b).
        if (
            withCards &&
            variant === "spend" &&
            values.type === "click" &&
            cardPicker.shortOf(values.cardId, parseAmountInput(values.amount))
        ) {
            setFocus("cardId");
            return;
        }
        submittingRef.current = true;
        try {
            const category = withCategory
                ? (categories.find((item) => item.id === values.expenseCategoryId) ?? null)
                : null;
            const comment = values.comment.trim();
            const card = withCards && values.type === "click" ? cardPicker.resolve(values.cardId) : null;
            const cardId = withCards && values.type === "click" ? cardPicker.requestId(values.cardId) : undefined;
            const payload: CashboxFormPayload = {
                amount: parseAmountInput(values.amount),
                ...(values.type ? { type: values.type } : {}),
                ...(comment ? { comment } : {}),
                ...(category ? { expense_category_id: category.id } : {}),
                ...(receipt.receiptId ? { receipt_id: receipt.receiptId } : {}),
                ...(cardId ? { card_id: cardId } : {}),
            };

            if (confirmCopy) {
                const ok = await confirm({
                    tone: "success",
                    title: confirmCopy.title,
                    description: t("v2MainCashbox.confirm.description"),
                    amount: {
                        value: payload.amount,
                        badge: payload.type ? <Badge>{typeName(payload.type)}</Badge> : undefined,
                    },
                    rows: [
                        { label: t("v2MainCashbox.confirm.cashbox"), value: confirmCopy.cashboxLabel },
                        ...(card && cardPicker.cards.length > 1
                            ? [{ label: t("cashboxCards.picker.confirmRow"), value: card.name }]
                            : []),
                        ...(category ? [{ label: t("v2MainCashbox.confirm.category"), value: category.name }] : []),
                        ...(payload.receipt_id
                            ? [{ label: t("receipt.confirm.label"), value: <ReceiptAttachedValue /> }]
                            : []),
                        ...(payload.comment
                            ? [{ label: t("v2MainCashbox.confirm.comment"), value: payload.comment, stacked: true }]
                            : []),
                    ],
                    confirmLabel: t("v2MainCashbox.confirm.submit"),
                    confirmIcon: Check,
                });
                if (!ok) return;
            }

            const result = await onSubmit(payload);
            if (result && result.receiptError) receipt.applyServerError(result.receiptError);
        } finally {
            submittingRef.current = false;
        }
    };

    const Icon = variant === "spend" ? Minus : Plus;
    const typeFieldId = `${fieldId}-type`;

    const categoryHint = categoriesFailed ? (
        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{t("v2MainCashbox.form.categoryLoadError")}</span>
            <Button
                variant="link"
                size="sm"
                onClick={() => void categoriesQuery.refetch()}
                className="max-md:min-h-11"
            >
                {t("v2MainCashbox.form.categoryRetry")}
            </Button>
        </span>
    ) : categoriesEmpty ? (
        manageCategoriesTo ? (
            <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>{t("v2MainCashbox.form.categoryNoneManage")}</span>
                {/* Boshqa sahifaga olib boradi — havola (`<Link>` + `buttonClasses`, CODE-MAP 2.1), tugma emas. */}
                <Link
                    to={manageCategoriesTo}
                    className={buttonClasses({ variant: "link", size: "sm", className: "max-md:min-h-11" })}
                >
                    {t("v2ExpenseCategories.manage")}
                </Link>
            </span>
        ) : (
            t("v2MainCashbox.form.categoryNone")
        )
    ) : selectedCategory?.description ? (
        t("v2MainCashbox.form.categoryIncludes", { text: selectedCategory.description })
    ) : undefined;

    return (
        <Dialog
            open={isOpen}
            onClose={handleClose}
            busy={busy}
            size="md"
            icon={Icon}
            title={title}
            description={subtitle ?? description}
            onSubmit={(event) => {
                // Rasm xatosi boshqa maydon xatolari bilan BIRGA ko'rinsin (`handleSubmit` xatoda `submitForm` ni chaqirmaydi).
                receipt.validate({ moveFocus: false });
                return handleSubmit(submitForm)(event);
            }}
            formProps={{ noValidate: true }}
            footer={
                <>
                    <Button variant="secondary" onClick={handleClose} disabled={busy}>
                        {t("v2MainCashbox.form.cancel")}
                    </Button>
                    <Button
                        type="submit"
                        leftIcon={Icon}
                        disabled={categoriesUnavailable || receiptBusy || salaryCategory}
                        aria-describedby={salaryCategory ? salaryNoticeId : undefined}
                        loading={busy}
                        loadingText={t("v2MainCashbox.form.saving")}
                    >
                        {submitLabel}
                    </Button>
                </>
            }
        >
            <Field label={t("v2MainCashbox.form.amount")} required error={errors.amount?.message}>
                <Controller
                    control={control}
                    name="amount"
                    render={({ field }) => (
                        <TextInput
                            mode="money"
                            size="lg"
                            name={field.name}
                            value={field.value}
                            onValueChange={field.onChange}
                            onBlur={field.onBlur}
                            placeholder="0"
                            autoComplete="off"
                            suffix={<Badge>{CURRENCY_LABEL[language]}</Badge>}
                        />
                    )}
                />
            </Field>

            {hasTypeOptions ? (
                <Field
                    id={typeFieldId}
                    labelAs="span"
                    label={typeLabel ?? t("v2MainCashbox.form.paymentType")}
                    required={requireType}
                    error={errors.type?.message}
                >
                    <Controller
                        control={control}
                        name="type"
                        render={({ field }) => (
                            <SegmentedControl
                                ariaLabel={typeLabel ?? t("v2MainCashbox.form.paymentType")}
                                aria-labelledby={`${typeFieldId}-label`}
                                aria-describedby={errors.type ? `${typeFieldId}-error` : undefined}
                                fullWidth
                                value={field.value}
                                onValueChange={field.onChange}
                                options={sourceTypes.map((item) => ({
                                    value: String(item.id),
                                    label: item.name,
                                    icon: TYPE_ICON[String(item.id)],
                                }))}
                            />
                        )}
                    />
                </Field>
            ) : null}

            {showCards ? (
                <Controller
                    control={control}
                    name="cardId"
                    render={({ field }) => (
                        <CashboxCardSelectField
                            ref={field.ref}
                            picker={cardPicker}
                            name={field.name}
                            value={field.value}
                            onChange={field.onChange}
                            onBlur={field.onBlur}
                            direction={variant === "spend" ? "out" : "in"}
                            amount={parseAmountInput(watch("amount"))}
                            balanceVisible={balanceVisible}
                        />
                    )}
                />
            ) : null}

            {withCategory ? (
                <Field
                    labelAs="span"
                    label={t("v2MainCashbox.form.category")}
                    required
                    hint={categoryHint}
                    error={errors.expenseCategoryId?.message}
                    disabled={categoriesUnavailable}
                >
                    <Controller
                        control={control}
                        name="expenseCategoryId"
                        render={({ field }) => (
                            <Select
                                searchable
                                clearable
                                name={field.name}
                                value={field.value || null}
                                onChange={(value) => field.onChange(value ?? "")}
                                onBlur={field.onBlur}
                                options={categoryOptions}
                                placeholder={t("v2MainCashbox.form.categoryPlaceholder")}
                                listLabel={t("v2MainCashbox.form.categoryListLabel")}
                                clearLabel={t("v2MainCashbox.form.categoryClear")}
                                loading={categoriesQuery.isLoading}
                                loadingText={t("v2MainCashbox.form.categoryLoading")}
                                noOptionsText={t("v2MainCashbox.form.categoryEmpty")}
                            />
                        )}
                    />
                </Field>
            ) : null}

            {salaryCategory ? (
                <InlineAlert
                    id={salaryNoticeId}
                    tone="info"
                    title={t("v2MainCashbox.form.salaryCategoryTitle")}
                    action={
                        onSalaryCategory ? (
                            <Button
                                variant="secondary"
                                size="sm"
                                leftIcon={Banknote}
                                onClick={() => {
                                    if (busy) return;
                                    handleClose();
                                    onSalaryCategory();
                                }}
                            >
                                {t("v2MainCashbox.form.salaryCategoryAction")}
                            </Button>
                        ) : undefined
                    }
                >
                    {t("v2MainCashbox.form.salaryCategoryText")}
                </InlineAlert>
            ) : null}

            {withCategory ? <ReceiptField receipt={receipt} viewerDescription={title} /> : null}

            <Field
                label={t("v2MainCashbox.form.comment")}
                required={requireComment}
                optional={!requireComment}
                error={errors.comment?.message}
            >
                <Controller
                    control={control}
                    name="comment"
                    render={({ field }) => (
                        <TextInput
                            multiline
                            rows={3}
                            name={field.name}
                            value={field.value}
                            onValueChange={field.onChange}
                            onBlur={field.onBlur}
                            placeholder={commentPlaceholder ?? t("commentPlaceholder")}
                        />
                    )}
                />
            </Field>
        </Dialog>
    );
};

export default memo(CashboxFormPopup);

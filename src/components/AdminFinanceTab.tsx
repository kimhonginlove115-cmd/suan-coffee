import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownRight,
  ArrowUpRight,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileSpreadsheet,
  Filter,
  Loader2,
  Pencil,
  Plus,
  ReceiptText,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AppLang,
  FinanceEntry,
  FinanceEntryType,
  FinancePaymentMethod,
  Order,
  ShopSettings,
} from '../types';
import { fetchWithTimeout } from '../utils/cafeUtils';
import { exportFinanceWorkbookXlsx, type UnifiedLedgerRow } from '../utils/excelExport';

interface AdminFinanceTabProps {
  lang: AppLang;
  adminToken: string | null;
  shopSettings: ShopSettings;
  orders: Order[];
  entries?: FinanceEntry[];
  onEntriesChange?: (next: FinanceEntry[]) => void;
  onRequireReauth: () => void;
  onViewOrderReceipt: (orderId: string) => void;
  onToast: (msg: string) => void;
}

type PeriodKey = 'today' | '7d' | 'month' | '30d' | 'all' | 'custom';
type SourceFilter = 'all' | 'manual' | 'order';

interface CategoryPresetItem {
  labelKm: string;
  labelEn: string;
  defaultTitleKm: string;
  defaultTitleEn: string;
  type: FinanceEntryType;
}

const EXPENSE_PRESETS: CategoryPresetItem[] = [
  {
    type: 'expense',
    labelKm: 'គ្រឿងផ្សំ (កាហ្វេ/ទឹកដោះគោ)',
    labelEn: 'Ingredients & Milk',
    defaultTitleKm: 'ទិញគ្រឿងផ្សំ / ទឹកដោះគោ / គ្រាប់កាហ្វេ',
    defaultTitleEn: 'Ingredients, Milk & Coffee Beans',
  },
  {
    type: 'expense',
    labelKm: 'កែវ / ទុយោ / ថង់',
    labelEn: 'Cups & Packaging',
    defaultTitleKm: 'ទិញកែវ ទុយោ និងថង់វេចខ្ចប់',
    defaultTitleEn: 'Cups, Straws & Packaging',
  },
  {
    type: 'expense',
    labelKm: 'ទឹកកក / ទឹក / ភ្លើង',
    labelEn: 'Ice, Water & Utilities',
    defaultTitleKm: 'ថ្លៃទឹកកក ទឹក និងអគ្គិសនី',
    defaultTitleEn: 'Ice, Water & Electricity Bill',
  },
  {
    type: 'expense',
    labelKm: 'ប្រាក់ខែបុគ្គលិក',
    labelEn: 'Staff Salary',
    defaultTitleKm: 'បើកប្រាក់ខែ / ប្រាក់ឈ្នួលបុគ្គលិក',
    defaultTitleEn: 'Staff Salary & Wages',
  },
  {
    type: 'expense',
    labelKm: 'ថ្លៃជួលទីតាំង',
    labelEn: 'Shop Rent',
    defaultTitleKm: 'បង់ថ្លៃជួលតូប / ទីតាំងហាង',
    defaultTitleEn: 'Monthly Shop Rent',
  },
  {
    type: 'expense',
    labelKm: 'ដឹកជញ្ជូន / សាំង',
    labelEn: 'Delivery & Fuel',
    defaultTitleKm: 'ថ្លៃដឹកជញ្ជូន / ចាក់សាំង',
    defaultTitleEn: 'Delivery & Fuel Cost',
  },
  {
    type: 'expense',
    labelKm: 'សម្ភារៈ & ជួសជុល',
    labelEn: 'Equipment & Repair',
    defaultTitleKm: 'ទិញសម្ភារៈ ឬជួសជុលម៉ាស៊ីន',
    defaultTitleEn: 'Equipment & Maintenance',
  },
  {
    type: 'expense',
    labelKm: 'ផ្សព្វផ្សាយ / ផ្សេងៗ',
    labelEn: 'Marketing & Other',
    defaultTitleKm: 'ចំណាយផ្សព្វផ្សាយ / ផ្សេងៗ',
    defaultTitleEn: 'Marketing & Miscellaneous',
  },
];

const INCOME_PRESETS: CategoryPresetItem[] = [
  {
    type: 'income',
    labelKm: 'លក់ផ្ទាល់នៅហាង (Walk-in)',
    labelEn: 'Walk-in / Offline Sales',
    defaultTitleKm: 'ចំណូលលក់ផ្ទាល់ប្រចាំថ្ងៃនៅហាង',
    defaultTitleEn: 'Daily Walk-in Sales',
  },
  {
    type: 'income',
    labelKm: 'កម្ម៉ង់ពិសេស / Catering',
    labelEn: 'Catering / Bulk Order',
    defaultTitleKm: 'ចំណូលកម្ម៉ង់ពិសេស / កញ្ចប់ប្រជុំ',
    defaultTitleEn: 'Catering / Bulk Event Order',
  },
  {
    type: 'income',
    labelKm: 'សេវាដឹកជញ្ជូន / Tip',
    labelEn: 'Delivery Fee / Tip',
    defaultTitleKm: 'ចំណូលពីសេវាដឹកជញ្ជូន / Tip',
    defaultTitleEn: 'Delivery Service / Tips',
  },
  {
    type: 'income',
    labelKm: 'ចំណូលផ្សេងៗ',
    labelEn: 'Other Income',
    defaultTitleKm: 'ចំណូលបន្ថែមផ្សេងៗ',
    defaultTitleEn: 'Other Additional Income',
  },
];

const QUICK_LAUNCH_TEMPLATES: CategoryPresetItem[] = [
  EXPENSE_PRESETS[0],
  EXPENSE_PRESETS[2],
  EXPENSE_PRESETS[1],
  EXPENSE_PRESETS[3],
  EXPENSE_PRESETS[4],
  INCOME_PRESETS[0],
];

const USD_QUICK_AMOUNTS = [1, 2, 5, 10, 20, 50];
const KHR_QUICK_AMOUNTS = [5000, 10000, 20000, 50000, 100000];

const FINANCE_CACHE_KEY = 'cafe_admin_finance_v1';

function toLocalDateStr(input?: number | Date): string {
  const d = input instanceof Date ? input : typeof input === 'number' ? new Date(input) : new Date();
  if (Number.isNaN(d.getTime())) return toLocalDateStr(new Date());
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDaysLocal(base: Date, deltaDays: number): string {
  const copy = new Date(base.getFullYear(), base.getMonth(), base.getDate() + deltaDays);
  return toLocalDateStr(copy);
}

function formatDateGroupLabel(dateStr: string, todayStr: string, yesterdayStr: string, isEn: boolean): string {
  if (dateStr === todayStr) return isEn ? `Today · ${dateStr}` : `ថ្ងៃនេះ · ${dateStr}`;
  if (dateStr === yesterdayStr) return isEn ? `Yesterday · ${dateStr}` : `ម្សិលមិញ · ${dateStr}`;
  return dateStr;
}

function loadCachedFinanceEntries(): FinanceEntry[] {
  try {
    const raw = localStorage.getItem(FINANCE_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCachedFinanceEntries(list: FinanceEntry[]): void {
  try {
    localStorage.setItem(FINANCE_CACHE_KEY, JSON.stringify(list.slice(0, 500)));
  } catch {
    // ignore storage quota errors
  }
}

export function AdminFinanceTab({
  lang,
  adminToken,
  shopSettings,
  orders,
  entries: entriesProp,
  onEntriesChange,
  onRequireReauth,
  onViewOrderReceipt,
  onToast,
}: AdminFinanceTabProps) {
  const isEn = lang === 'en';
  const khrRate = Math.max(100, Number(shopSettings.khqrKhrRate) || 4100);
  const todayStr = toLocalDateStr();
  const yesterdayStr = addDaysLocal(new Date(), -1);

  const [internalEntries, setInternalEntries] = useState<FinanceEntry[]>(() => entriesProp ?? loadCachedFinanceEntries());
  const entries = entriesProp ?? internalEntries;
  const applyEntries = (next: FinanceEntry[]) => {
    setInternalEntries(next);
    saveCachedFinanceEntries(next);
    if (onEntriesChange) onEntriesChange(next);
  };

  const [loading, setLoading] = useState<boolean>(!entriesProp);
  const [saving, setSaving] = useState<boolean>(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Quick Entry Form State
  const [showForm, setShowForm] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formType, setFormType] = useState<FinanceEntryType>('expense');
  const [formCategory, setFormCategory] = useState<string>(EXPENSE_PRESETS[0].labelKm);
  const [formTitle, setFormTitle] = useState<string>('');
  const [formCurrency, setFormCurrency] = useState<'USD' | 'KHR'>('USD');
  const [formAmountRaw, setFormAmountRaw] = useState<string>('');
  const [formDate, setFormDate] = useState<string>(todayStr);
  const [formPayment, setFormPayment] = useState<FinancePaymentMethod>('Cash');
  const [formNote, setFormNote] = useState<string>('');
  const keepFormOpenAfterSaveRef = useRef<boolean>(false);
  const titleEditedManuallyRef = useRef<boolean>(false);
  const formRef = useRef<HTMLDivElement | null>(null);
  const amountInputRef = useRef<HTMLInputElement | null>(null);

  // Filter & Organization Controls
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [customFrom, setCustomFrom] = useState<string>(addDaysLocal(new Date(), -29));
  const [customTo, setCustomTo] = useState<string>(todayStr);
  const [includeOrders, setIncludeOrders] = useState<boolean>(true);
  const [verifiedOrdersOnly, setVerifiedOrdersOnly] = useState<boolean>(false);
  const [typeFilter, setTypeFilter] = useState<'all' | FinanceEntryType>('all');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [groupByDate, setGroupByDate] = useState<boolean>(true);
  const [breakdownTab, setBreakdownTab] = useState<'expense' | 'income'>('expense');
  const [showAnalytics, setShowAnalytics] = useState<boolean>(true);

  // Load entries from server
  useEffect(() => {
    if (!adminToken) {
      setLoading(false);
      return;
    }
    const ctrl = new AbortController();
    if (entries.length === 0) setLoading(true);
    fetchWithTimeout(
      '/api/admin/finance',
      {
        headers: { Authorization: `Bearer ${adminToken}` },
        signal: ctrl.signal,
      },
      10000
    )
      .then((res) => {
        if (res.status === 401) {
          onRequireReauth();
          return null;
        }
        return res.json();
      })
      .then((data: { ok?: boolean; entries?: FinanceEntry[] } | null) => {
        if (data?.ok && Array.isArray(data.entries)) {
          setInternalEntries(data.entries);
          saveCachedFinanceEntries(data.entries);
          if (onEntriesChange) onEntriesChange(data.entries);
        }
      })
      .catch(() => {
        // retain cached entries if network fails transiently
      })
      .finally(() => {
        setLoading(false);
      });
    return () => ctrl.abort();
  }, [adminToken, onRequireReauth]);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const t = window.setTimeout(() => setConfirmDeleteId(null), 3500);
    return () => window.clearTimeout(t);
  }, [confirmDeleteId]);

  useEffect(() => {
    if (!showForm) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        setShowForm(false);
        setEditingId(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [showForm, saving]);

  const activePresets = formType === 'expense' ? EXPENSE_PRESETS : INCOME_PRESETS;

  const openNewForm = (targetType: FinanceEntryType, preset?: CategoryPresetItem) => {
    const presets = targetType === 'expense' ? EXPENSE_PRESETS : INCOME_PRESETS;
    const chosen = preset ?? presets[0];
    titleEditedManuallyRef.current = false;
    setEditingId(null);
    setFormType(targetType);
    setFormCategory(isEn ? chosen.labelEn : chosen.labelKm);
    setFormTitle(isEn ? chosen.defaultTitleEn : chosen.defaultTitleKm);
    setFormCurrency('USD');
    setFormAmountRaw('');
    setFormDate(toLocalDateStr());
    setFormPayment('Cash');
    setFormNote('');
    setShowForm(true);
    if (typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches) {
      window.setTimeout(() => {
        amountInputRef.current?.focus();
      }, 80);
    }
  };

  const handleEditEntry = (entry: FinanceEntry) => {
    titleEditedManuallyRef.current = true;
    setEditingId(entry.id);
    setFormType(entry.type);
    setFormCategory(entry.category);
    setFormTitle(entry.title);
    if (entry.currencyInput === 'KHR' && entry.amountKhr) {
      setFormCurrency('KHR');
      setFormAmountRaw(String(entry.amountKhr));
    } else {
      setFormCurrency('USD');
      setFormAmountRaw(String(entry.amount));
    }
    setFormDate(entry.date || todayStr);
    setFormPayment(entry.paymentMethod || 'Cash');
    setFormNote(entry.note || '');
    setShowForm(true);
  };

  const handleDuplicateEntry = (entry: FinanceEntry) => {
    titleEditedManuallyRef.current = true;
    setEditingId(null);
    setFormType(entry.type);
    setFormCategory(entry.category);
    setFormTitle(entry.title);
    if (entry.currencyInput === 'KHR' && entry.amountKhr) {
      setFormCurrency('KHR');
      setFormAmountRaw(String(entry.amountKhr));
    } else {
      setFormCurrency('USD');
      setFormAmountRaw(String(entry.amount));
    }
    setFormDate(toLocalDateStr());
    setFormPayment(entry.paymentMethod || 'Cash');
    setFormNote(entry.note || '');
    setShowForm(true);
    onToast(
      isEn
        ? 'Copied details to today — adjust amount & Save'
        : 'បានចម្លងទិន្នន័យមកថ្ងៃនេះ — កែប្រែរួចចុចរក្សាទុក'
    );
    window.setTimeout(() => {
      amountInputRef.current?.focus();
    }, 80);
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const rawNum = Number(formAmountRaw);
    if (!Number.isFinite(rawNum) || rawNum <= 0) {
      onToast(isEn ? 'Please enter a valid amount (> 0)' : 'សូមបញ្ចូលចំនួនទឹកប្រាក់ត្រឹមត្រូវ (> 0)');
      return;
    }

    const amountUsd =
      formCurrency === 'KHR'
        ? Math.round((rawNum / khrRate) * 100) / 100
        : Math.round(rawNum * 100) / 100;

    if (amountUsd <= 0) {
      onToast(isEn ? 'Converted USD amount must be at least $0.01' : 'ទឹកប្រាក់ត្រូវតែយ៉ាងតិច $0.01');
      return;
    }

    const cleanCategory = formCategory.trim() || (formType === 'expense' ? 'ចំណាយផ្សេងៗ' : 'ចំណូលផ្សេងៗ');
    const cleanTitle = formTitle.trim() || cleanCategory;

    setSaving(true);
    try {
      const payload = {
        ...(editingId ? { id: editingId } : {}),
        type: formType,
        category: cleanCategory,
        title: cleanTitle,
        amount: amountUsd,
        currencyInput: formCurrency,
        ...(formCurrency === 'KHR' ? { amountKhr: Math.round(rawNum) } : {}),
        paymentMethod: formPayment,
        date: formDate || todayStr,
        note: formNote.trim() || undefined,
      };

      if (adminToken) {
        const res = await fetchWithTimeout(
          '/api/admin/finance',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify(payload),
          },
          10000
        );
        if (res.status === 401) {
          onRequireReauth();
          return;
        }
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          entries?: FinanceEntry[];
        };
        if (!res.ok || !data.ok) {
          onToast(data.error || (isEn ? 'Failed to save entry' : 'មិនអាចរក្សាទុកទិន្នន័យបានទេ'));
          return;
        }
        if (Array.isArray(data.entries)) {
          applyEntries(data.entries);
        }
      } else {
        const now = Date.now();
        const localEntry: FinanceEntry = {
          id: editingId || `FIN-${now.toString(36).toUpperCase()}`,
          type: payload.type,
          category: payload.category,
          title: payload.title,
          amount: payload.amount,
          currencyInput: payload.currencyInput,
          amountKhr: payload.amountKhr,
          paymentMethod: payload.paymentMethod,
          date: payload.date,
          note: payload.note,
          createdAt: now,
        };
        const next = editingId
          ? entries.map((it) => (it.id === editingId ? { ...it, ...localEntry, createdAt: it.createdAt } : it))
          : [localEntry, ...entries];
        applyEntries(next);
      }

      onToast(
        editingId
          ? isEn
            ? '✓ Updated transaction!'
            : '✓ បានកែប្រែប្រតិបត្តិការជោគជ័យ!'
          : formType === 'expense'
            ? isEn
              ? '✓ Expense recorded!'
              : '✓ បានកត់ត្រាចំណាយជោគជ័យ!'
            : isEn
              ? '✓ Income recorded!'
              : '✓ បានកត់ត្រាចំណូលជោគជ័យ!'
      );

      const keepOpen = keepFormOpenAfterSaveRef.current && !editingId;
      keepFormOpenAfterSaveRef.current = false;
      titleEditedManuallyRef.current = false;
      setEditingId(null);
      setFormTitle('');
      setFormAmountRaw('');
      setFormNote('');
      if (keepOpen) {
        window.setTimeout(() => amountInputRef.current?.focus(), 40);
      } else {
        setShowForm(false);
      }
    } catch {
      onToast(isEn ? 'Could not reach server' : 'មិនអាចភ្ជាប់ទៅ Server បានទេ');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEntry = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    try {
      if (adminToken) {
        const res = await fetchWithTimeout(
          `/api/admin/finance/${encodeURIComponent(id)}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${adminToken}` },
          },
          10000
        );
        if (res.status === 401) {
          onRequireReauth();
          return;
        }
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          entries?: FinanceEntry[];
        };
        if (res.ok && data.ok && Array.isArray(data.entries)) {
          applyEntries(data.entries);
        }
      } else {
        const next = entries.filter((e) => e.id !== id);
        applyEntries(next);
      }
      setConfirmDeleteId(null);
      onToast(isEn ? 'Deleted transaction' : 'បានលុបប្រតិបត្តិការរួចរាល់');
    } catch {
      onToast(isEn ? 'Could not delete transaction' : 'មិនអាចលុបទិន្នន័យបានទេ');
    } finally {
      setDeletingId(null);
    }
  };

  // Compute Date Window [startDateStr, endDateStr]
  const dateRange = useMemo(() => {
    const now = new Date();
    const today = toLocalDateStr(now);
    if (period === 'today') return { start: today, end: today, label: isEn ? `Today (${today})` : `ថ្ងៃនេះ (${today})` };
    if (period === '7d') {
      const start = addDaysLocal(now, -6);
      return { start, end: today, label: isEn ? `Last 7 Days (${start} to ${today})` : `៧ ថ្ងៃចុងក្រោយ (${start} ដល់ ${today})` };
    }
    if (period === 'month') {
      const start = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
      return { start, end: today, label: isEn ? `This Month (${start} to ${today})` : `ខែនេះ (${start} ដល់ ${today})` };
    }
    if (period === '30d') {
      const start = addDaysLocal(now, -29);
      return { start, end: today, label: isEn ? `Last 30 Days (${start} to ${today})` : `៣០ ថ្ងៃចុងក្រោយ (${start} ដល់ ${today})` };
    }
    if (period === 'custom') {
      const s = customFrom <= customTo ? customFrom : customTo;
      const e = customFrom <= customTo ? customTo : customFrom;
      return { start: s, end: e, label: `${s} ~ ${e}` };
    }
    return { start: '', end: '', label: isEn ? 'All Time' : 'គ្រប់ពេលទាំងអស់' };
  }, [period, customFrom, customTo, isEn]);

  const inDateWindow = (dateStr: string) => {
    if (!dateRange.start && !dateRange.end) return true;
    if (dateRange.start && dateStr < dateRange.start) return false;
    if (dateRange.end && dateStr > dateRange.end) return false;
    return true;
  };

  const periodManualEntries = useMemo(
    () => entries.filter((e) => e.entryKind !== 'archived_order' && inDateWindow(e.date || todayStr)),
    [entries, dateRange, todayStr]
  );

  const periodOrders = useMemo(() => {
    return orders.filter((o) => {
      if (verifiedOrdersOnly && !o.paymentVerified) return false;
      const dStr = o.createdAt ? toLocalDateStr(o.createdAt) : todayStr;
      return inDateWindow(dStr);
    });
  }, [orders, verifiedOrdersOnly, dateRange, todayStr]);

  const periodArchivedOrderEntries = useMemo(() => {
    const activeIds = new Set(orders.map((o) => o.id));
    return entries.filter((e) => {
      if (e.entryKind !== 'archived_order') return false;
      if (e.sourceOrderId && activeIds.has(e.sourceOrderId)) return false;
      if (verifiedOrdersOnly && e.orderPaid === false) return false;
      return inDateWindow(e.date || todayStr);
    });
  }, [entries, orders, verifiedOrdersOnly, dateRange, todayStr]);

  // Unified Cashflow Rows inside Date Window (prior to type/category/search filters)
  const periodLedgerRows = useMemo<UnifiedLedgerRow[]>(() => {
    const manualRows: UnifiedLedgerRow[] = periodManualEntries.map((e) => ({
      id: e.id,
      date: e.date || todayStr,
      createdAt: e.createdAt || 0,
      type: e.type,
      source: 'manual',
      category: e.category,
      title: e.title,
      paymentMethod: e.paymentMethod || 'Cash',
      amount: Number(e.amount || 0),
      note: e.note || (e.currencyInput === 'KHR' && e.amountKhr ? `${e.amountKhr.toLocaleString()} ៛` : undefined),
    }));

    if (!includeOrders) {
      return manualRows.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    }

    const orderRows: UnifiedLedgerRow[] = periodOrders.map((o) => {
      const dStr = o.createdAt ? toLocalDateStr(o.createdAt) : todayStr;
      const itemsShort = (o.items || [])
        .slice(0, 3)
        .map((it) => `${it.qty}x ${it.name}`)
        .join(', ');
      const extraCount = Math.max(0, (o.items || []).length - 3);
      return {
        id: o.id,
        date: dStr,
        createdAt: o.createdAt || 0,
        type: 'income',
        source: 'order',
        category: isEn ? 'Order Sales' : 'ការលក់ (Orders)',
        title: `${o.id} · ${o.customer?.name || (isEn ? 'Customer' : 'អតិថិជន')}${
          itemsShort ? ` (${itemsShort}${extraCount > 0 ? ` +${extraCount}` : ''})` : ''
        }`,
        paymentMethod: o.payment === 'KHQR / ABA' ? 'KHQR / ABA' : 'Cash',
        amount: Number(o.grandTotal || 0),
        note: o.paymentVerified ? (isEn ? 'Paid' : 'ទូទាត់រួច') : isEn ? 'Unpaid' : 'មិនទាន់គិតលុយ',
      };
    });

    const archivedOrderRows: UnifiedLedgerRow[] = periodArchivedOrderEntries.map((e) => ({
      id: e.id,
      date: e.date || todayStr,
      createdAt: e.createdAt || 0,
      type: 'income',
      source: 'order',
      isArchivedOrder: true,
      sourceOrderId: e.sourceOrderId,
      orderPaid: e.orderPaid,
      category: isEn ? 'Order Sales' : 'ការលក់ (Orders)',
      title: e.title,
      paymentMethod: e.paymentMethod || 'Cash',
      amount: Number(e.amount || 0),
      note: e.note || (isEn ? 'Saved after order deleted' : 'រក្សាទុកពី Order ដែលបានលុប'),
    }));

    return [...manualRows, ...orderRows, ...archivedOrderRows].sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt
    );
  }, [periodManualEntries, periodOrders, periodArchivedOrderEntries, includeOrders, isEn, todayStr]);

  // Period Financial Summary
  const financialSummary = useMemo(() => {
    let orderIncome = 0;
    let manualIncome = 0;
    let totalExpense = 0;
    let expenseCount = 0;
    let incomeCount = 0;
    let cashNet = 0;
    let khqrNet = 0;
    let bankNet = 0;

    const expCatMap = new Map<string, { category: string; count: number; total: number }>();
    const incCatMap = new Map<string, { category: string; count: number; total: number }>();

    for (const row of periodLedgerRows) {
      const amt = Number(row.amount || 0);
      if (row.type === 'income') {
        incomeCount += 1;
        if (row.source === 'order') orderIncome += amt;
        else manualIncome += amt;

        if (row.paymentMethod === 'KHQR / ABA') khqrNet += amt;
        else if (row.paymentMethod === 'Bank Transfer') bankNet += amt;
        else cashNet += amt;

        const cur = incCatMap.get(row.category) || { category: row.category, count: 0, total: 0 };
        cur.count += 1;
        cur.total += amt;
        incCatMap.set(row.category, cur);
      } else {
        expenseCount += 1;
        totalExpense += amt;

        if (row.paymentMethod === 'KHQR / ABA') khqrNet -= amt;
        else if (row.paymentMethod === 'Bank Transfer') bankNet -= amt;
        else cashNet -= amt;

        const cur = expCatMap.get(row.category) || { category: row.category, count: 0, total: 0 };
        cur.count += 1;
        cur.total += amt;
        expCatMap.set(row.category, cur);
      }
    }

    const totalIncome = orderIncome + manualIncome;
    const netProfit = totalIncome - totalExpense;
    const marginPercent = totalIncome > 0 ? (netProfit / totalIncome) * 100 : totalExpense > 0 ? -100 : 0;

    return {
      orderIncome,
      manualIncome,
      totalIncome,
      totalExpense,
      netProfit,
      marginPercent,
      expenseCount,
      incomeCount,
      cashNet,
      khqrNet,
      bankNet,
      expenseCategories: Array.from(expCatMap.values()).sort((a, b) => b.total - a.total),
      incomeCategories: Array.from(incCatMap.values()).sort((a, b) => b.total - a.total),
    };
  }, [periodLedgerRows]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const row of periodLedgerRows) set.add(row.category);
    return Array.from(set);
  }, [periodLedgerRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return periodLedgerRows.filter((row) => {
      if (typeFilter !== 'all' && row.type !== typeFilter) return false;
      if (sourceFilter !== 'all' && row.source !== sourceFilter) return false;
      if (categoryFilter !== 'all' && row.category !== categoryFilter) return false;
      if (q) {
        const hay = `${row.title} ${row.category} ${row.note || ''} ${row.paymentMethod} ${row.date}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [periodLedgerRows, typeFilter, sourceFilter, categoryFilter, searchQuery]);

  const filteredTotals = useMemo(() => {
    let inc = 0;
    let exp = 0;
    for (const r of filteredRows) {
      if (r.type === 'income') inc += r.amount;
      else exp += r.amount;
    }
    return { inc, exp, net: inc - exp };
  }, [filteredRows]);

  const groupedByDate = useMemo(() => {
    const groups: Array<{
      date: string;
      rows: UnifiedLedgerRow[];
      income: number;
      expense: number;
      net: number;
    }> = [];
    const map = new Map<string, (typeof groups)[number]>();
    for (const r of filteredRows) {
      let grp = map.get(r.date);
      if (!grp) {
        grp = { date: r.date, rows: [], income: 0, expense: 0, net: 0 };
        map.set(r.date, grp);
        groups.push(grp);
      }
      grp.rows.push(r);
      if (r.type === 'income') grp.income += r.amount;
      else grp.expense += r.amount;
      grp.net = grp.income - grp.expense;
    }
    return groups;
  }, [filteredRows]);

  const manualEntriesMap = useMemo(() => {
    const map = new Map<string, FinanceEntry>();
    for (const e of entries) map.set(e.id, e);
    return map;
  }, [entries]);

  const hasActiveLedgerFilters =
    typeFilter !== 'all' || sourceFilter !== 'all' || categoryFilter !== 'all' || searchQuery.trim() !== '';

  const resetLedgerFilters = () => {
    setTypeFilter('all');
    setSourceFilter('all');
    setCategoryFilter('all');
    setSearchQuery('');
  };

  const handleExportExcel = async () => {
    if (periodLedgerRows.length === 0 && periodOrders.length === 0) {
      onToast(
        isEn
          ? 'No transactions in this period to export.'
          : 'មិនទាន់មានទិន្នន័យចំណូល/ចំណាយក្នុងរយៈពេលនេះសម្រាប់ទាញយកទេ!'
      );
      return;
    }
    try {
      await exportFinanceWorkbookXlsx({
        shopName: shopSettings.shopName || shopSettings.brandTitle,
        brandTitle: shopSettings.brandTitle,
        logoImg: shopSettings.logoImg,
        lang,
        periodLabel: dateRange.label,
        khrRate,
        includeOrders,
        verifiedOrdersOnly,
        orders: periodOrders,
        manualEntries: periodManualEntries,
        ledgerRows: filteredRows,
        summary: financialSummary,
        expenseCategories: financialSummary.expenseCategories,
        incomeCategories: financialSummary.incomeCategories,
      });
      onToast(
        isEn
          ? '✓ Downloaded formatted Excel (.xlsx) report!'
          : '✓ បានទាញយកតារាង Excel (.xlsx) យ៉ាងស្អាតជោគជ័យ!'
      );
    } catch {
      onToast(
        isEn
          ? 'Could not export Excel report. Please try again.'
          : 'មិនអាចទាញយកតារាង Excel បានទេ សូមព្យាយាមម្តងទៀត!'
      );
    }
  };

  const handleExportCsv = () => {
    if (!filteredRows.length) {
      onToast(isEn ? 'No transactions to export.' : 'មិនទាន់មានទិន្នន័យសម្រាប់ទាញយកទេ!');
      return;
    }
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = [
      'No.',
      'Date',
      'Type',
      'Category',
      'Description',
      'Payment Method',
      'Source',
      'Income (+ USD)',
      'Expense (- USD)',
      'Note',
    ];
    const rows = filteredRows.map((r, i) =>
      [
        i + 1,
        esc(r.date),
        esc(r.type === 'income' ? 'Income' : 'Expense'),
        esc(r.category),
        esc(r.title),
        esc(r.paymentMethod),
        esc(r.source === 'order' ? 'Order Sales' : 'Manual'),
        r.type === 'income' ? r.amount.toFixed(2) : '0.00',
        r.type === 'expense' ? r.amount.toFixed(2) : '0.00',
        esc(r.note || ''),
      ].join(',')
    );
    const totalRow = [
      esc(`TOTAL (${filteredRows.length})`),
      '',
      '',
      '',
      '',
      '',
      '',
      filteredTotals.inc.toFixed(2),
      filteredTotals.exp.toFixed(2),
      esc(`Net: $${filteredTotals.net.toFixed(2)}`),
    ].join(',');
    const csv = [header.map(esc).join(','), ...rows, '', totalRow].join('\r\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug =
      (shopSettings.brandTitle || 'shop')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'shop';
    a.download = `${slug}-finance-${todayStr}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
    onToast(isEn ? '✓ Exported Finance CSV!' : '✓ បានទាញយកឯកសារ CSV រួចរាល់!');
  };

  const ratioTotal = financialSummary.totalIncome + financialSummary.totalExpense;
  const incomePct = ratioTotal > 0 ? Math.round((financialSummary.totalIncome / ratioTotal) * 100) : 50;
  const convertedPreviewUsd =
    formCurrency === 'KHR' && Number(formAmountRaw) > 0
      ? Math.round((Number(formAmountRaw) / khrRate) * 100) / 100
      : null;
  const convertedPreviewKhr =
    formCurrency === 'USD' && Number(formAmountRaw) > 0
      ? Math.round(Number(formAmountRaw) * khrRate)
      : null;

  const activeCategoryBreakdown =
    breakdownTab === 'expense' ? financialSummary.expenseCategories : financialSummary.incomeCategories;
  const activeCategoryTotal =
    breakdownTab === 'expense' ? financialSummary.totalExpense : financialSummary.totalIncome;

  const renderDesktopRow = (row: UnifiedLedgerRow) => {
    const isIncome = row.type === 'income';
    const entryRecord =
      row.source === 'manual' || row.isArchivedOrder ? manualEntriesMap.get(row.id) : undefined;
    const isConfirmingDel = confirmDeleteId === row.id;

    return (
      <tr
        key={`${row.source}-${row.isArchivedOrder ? 'arch-' : ''}${row.id}`}
        className="hover:bg-slate-50/90 transition-colors"
      >
        <td className="py-2.5 px-3.5 font-mono-num tabular-nums text-slate-600 whitespace-nowrap w-[108px]">
          {row.date}
        </td>
        <td className="py-2.5 px-3 whitespace-nowrap w-[96px]">
          <span
            className={`font-semibold inline-flex items-center gap-1 ${
              isIncome ? 'text-emerald-700' : 'text-rose-600'
            }`}
          >
            {isIncome ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
            <span>{isIncome ? (isEn ? 'Income' : 'ចំណូល') : isEn ? 'Expense' : 'ចំណាយ'}</span>
          </span>
        </td>
        <td className="py-2.5 px-3 min-w-[220px]">
          <p className="font-semibold text-slate-900 leading-snug">{row.title}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {row.category}
            {row.note ? ` · ${row.note}` : ''}
          </p>
        </td>
        <td className="py-2.5 px-3 whitespace-nowrap text-slate-600">
          <span>{row.paymentMethod}</span>
          <span className="text-slate-300 mx-1.5">·</span>
          <span className={row.isArchivedOrder ? 'text-[#0D4A3E] font-semibold' : 'text-slate-400'}>
            {row.isArchivedOrder
              ? isEn
                ? 'Saved Order'
                : 'Order រក្សាទុក'
              : row.source === 'order'
                ? isEn
                  ? 'Order'
                  : 'វិក្កយបត្រ'
                : isEn
                  ? 'Book'
                  : 'កត់ត្រា'}
          </span>
        </td>
        <td className="py-2.5 px-3 text-right font-mono-num tabular-nums whitespace-nowrap">
          <div className={`font-bold ${isIncome ? 'text-emerald-700' : 'text-rose-600'}`}>
            {isIncome ? '+' : '-'}${row.amount.toFixed(2)}
          </div>
          <div className="text-[10px] text-slate-400">
            {Math.round(row.amount * khrRate).toLocaleString()} ៛
          </div>
        </td>
        <td className="py-2.5 px-3.5 text-right whitespace-nowrap w-[120px]">
          {entryRecord ? (
            <div className="inline-flex items-center justify-end gap-1">
              <button
                type="button"
                onClick={() => handleEditEntry(entryRecord)}
                title={isEn ? 'Edit' : 'កែប្រែ'}
                className="p-1.5 rounded-lg text-slate-500 hover:text-[#0D4A3E] hover:bg-[#E8F2EF]"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              {!row.isArchivedOrder && (
                <button
                  type="button"
                  onClick={() => handleDuplicateEntry(entryRecord)}
                  title={isEn ? 'Copy to today' : 'ចម្លងបញ្ចូលថ្ងៃនេះ'}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              )}
              {isConfirmingDel ? (
                <button
                  type="button"
                  onClick={() => handleDeleteEntry(entryRecord.id)}
                  disabled={deletingId === entryRecord.id}
                  className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold whitespace-nowrap shrink-0"
                >
                  {deletingId === entryRecord.id ? '...' : isEn ? 'Confirm' : 'បញ្ជាក់លុប'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(entryRecord.id)}
                  title={isEn ? 'Delete' : 'លុប'}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onViewOrderReceipt(row.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold whitespace-nowrap shrink-0"
            >
              <ReceiptText className="w-3 h-3" />
              <span>{isEn ? 'Receipt' : 'វិក្កយបត្រ'}</span>
            </button>
          )}
        </td>
      </tr>
    );
  };

  const renderMobileCard = (row: UnifiedLedgerRow) => {
    const isIncome = row.type === 'income';
    const entryRecord =
      row.source === 'manual' || row.isArchivedOrder ? manualEntriesMap.get(row.id) : undefined;
    const isConfirmingDel = confirmDeleteId === row.id;

    return (
      <div key={`${row.source}-${row.isArchivedOrder ? 'arch-' : ''}${row.id}`} className="p-3.5 space-y-2.5 bg-white">
        <div className="flex items-start gap-2.5">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
              isIncome ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-600'
            }`}
          >
            {isIncome ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownRight className="w-4 h-4" />}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[13px] font-bold text-slate-900 leading-snug break-words">{row.title}</p>
                <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                  <span>{row.category}</span>
                  <span className="text-slate-300 mx-1">·</span>
                  <span>{row.paymentMethod}</span>
                  {!groupByDate && (
                    <>
                      <span className="text-slate-300 mx-1">·</span>
                      <span className="font-mono-num tabular-nums">{row.date}</span>
                    </>
                  )}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p
                  className={`text-[15px] font-extrabold font-mono-num tabular-nums leading-tight ${
                    isIncome ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {isIncome ? '+' : '-'}${row.amount.toFixed(2)}
                </p>
                <p className="text-[10px] text-slate-400 font-mono-num tabular-nums mt-0.5">
                  {Math.round(row.amount * khrRate).toLocaleString()} ៛
                </p>
              </div>
            </div>
            {row.note && (
              <p className="text-[11px] text-slate-500 mt-1 line-clamp-2 leading-snug">{row.note}</p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <span
            className={`text-[11px] truncate ${
              row.isArchivedOrder ? 'text-[#0D4A3E] font-semibold' : 'text-slate-400'
            }`}
          >
            {row.isArchivedOrder
              ? isEn
                ? 'Saved Order'
                : 'រក្សាទុកពី Order'
              : row.source === 'order'
                ? isEn
                  ? 'Order Sales'
                  : 'ស្វ័យប្រវត្តិពី Order'
                : isEn
                  ? 'Book Entry'
                  : 'កត់ត្រាក្នុងសៀវភៅ'}
          </span>

          {entryRecord ? (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleEditEntry(entryRecord)}
                className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Pencil className="w-3 h-3" />
                <span>{isEn ? 'Edit' : 'កែ'}</span>
              </button>
              {!row.isArchivedOrder && (
                <button
                  type="button"
                  onClick={() => handleDuplicateEntry(entryRecord)}
                  className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <Copy className="w-3 h-3" />
                  <span>{isEn ? 'Copy' : 'ចម្លង'}</span>
                </button>
              )}
              {isConfirmingDel ? (
                <button
                  type="button"
                  onClick={() => handleDeleteEntry(entryRecord.id)}
                  disabled={deletingId === entryRecord.id}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-600 text-white text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  {deletingId === entryRecord.id ? '...' : isEn ? 'Confirm' : 'លុបមែន'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(entryRecord.id)}
                  aria-label={isEn ? 'Delete' : 'លុប'}
                  className="min-h-[38px] min-w-[38px] px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Del' : 'លុប'}</span>
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onViewOrderReceipt(row.id)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ReceiptText className="w-3.5 h-3.5" />
              <span>{isEn ? 'Receipt' : 'វិក្កយបត្រ'}</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3.5 sm:space-y-4 min-w-0 w-full max-w-full overflow-x-clip">
      {/* Top Action Header & 1-Tap Daily Quick Bookkeeping Strip */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden min-w-0 w-full max-w-full">
        <div className="p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2 min-w-0">
                <BookOpen className="w-5 h-5 text-[#0D4A3E] shrink-0" />
                <span className="truncate">
                  {isEn ? 'Income & Expense Book' : 'សៀវភៅចំណូល និងចំណាយ'}
                </span>
              </h2>
              <span className="sm:hidden text-[11px] font-mono-num tabular-nums text-slate-500 whitespace-nowrap shrink-0">
                $1 = {khrRate.toLocaleString()}៛
              </span>
            </div>
            <p className="hidden sm:block text-xs text-slate-500 mt-0.5">
              {isEn
                ? 'Log daily shop expenses & extra income in USD or KHR, track daily net profit, and export Excel reports.'
                : 'រៀបចំបញ្ជីចំណូល-ចំណាយប្រចាំថ្ងៃជាដុល្លារ ឬរៀល បូកសរុបចំណេញសុទ្ធស្វ័យប្រវត្តិ និងទាញយកតារាង Excel។'}
            </p>
          </div>

          <div className="space-y-2 sm:space-y-0 sm:flex sm:flex-wrap sm:items-center sm:gap-2 shrink-0 w-full lg:w-auto">
            <div className="grid grid-cols-2 sm:flex items-center gap-2">
              <button
                type="button"
                onClick={() => openNewForm('expense')}
                className="min-h-[48px] sm:min-h-[42px] bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-xs font-bold px-3.5 py-2.5 rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>{isEn ? 'Add Expense' : 'កត់ចំណាយ'}</span>
              </button>
              <button
                type="button"
                onClick={() => openNewForm('income')}
                className="min-h-[48px] sm:min-h-[42px] bg-[#0D4A3E] hover:bg-[#09352C] text-white text-xs sm:text-xs font-bold px-3.5 py-2.5 rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>{isEn ? 'Add Income' : 'កត់ចំណូល'}</span>
              </button>
            </div>
            <div className="grid grid-cols-2 sm:flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportExcel}
                className="min-h-[42px] bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold px-3 py-2 rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{isEn ? 'Excel (.xlsx)' : 'តារាង Excel'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="min-h-[42px] bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold px-3 py-2 rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>{isEn ? 'Export CSV' : 'ឯកសារ CSV'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* 1-Click Daily Quick Templates */}
        <div className="px-3.5 sm:px-4 py-2.5 bg-slate-50/80 border-t border-slate-100 flex items-center gap-2 overflow-x-auto hide-scrollbar w-full max-w-full min-w-0">
          <span className="text-[11px] font-bold text-slate-500 whitespace-nowrap shrink-0">
            {isEn ? 'Quick Log:' : 'កត់រហ័ស៖'}
          </span>
          {QUICK_LAUNCH_TEMPLATES.map((tpl) => (
            <button
              key={tpl.labelEn}
              type="button"
              onClick={() => openNewForm(tpl.type, tpl)}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                tpl.type === 'expense'
                  ? 'bg-white border-slate-200 text-slate-700 hover:border-rose-300 hover:text-rose-700'
                  : 'bg-white border-slate-200 text-[#0D4A3E] hover:border-[#0D4A3E]'
              }`}
            >
              <span className={tpl.type === 'expense' ? 'text-rose-600 font-bold' : 'text-emerald-700 font-bold'}>
                {tpl.type === 'expense' ? '−' : '+'}
              </span>
              <span>{isEn ? tpl.labelEn : tpl.labelKm}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Add / Edit Modal (Portaled Bottom Sheet on Mobile, Centered Dialog on Desktop) */}
      {showForm &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[95] bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
            onClick={() => {
              if (!saving) {
                setShowForm(false);
                setEditingId(null);
              }
            }}
          >
            <div
              ref={formRef}
              onClick={(e) => e.stopPropagation()}
              className="bg-white w-full max-w-full sm:max-w-xl min-w-0 rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl max-h-[90dvh] flex flex-col overflow-hidden"
            >
              {/* Mobile drag handle */}
              <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0">
                <div className="w-10 h-1 rounded-full bg-slate-300" />
              </div>

            {/* Sticky Modal Header */}
            <div className="px-4 sm:px-5 py-3 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h3 className="font-bold text-sm sm:text-base text-slate-900 truncate">
                  {editingId
                    ? isEn
                      ? 'Edit Transaction'
                      : 'កែប្រែប្រតិបត្តិការ'
                    : formType === 'expense'
                      ? isEn
                        ? 'Record New Expense'
                        : 'កត់ត្រាចំណាយថ្មី'
                      : isEn
                        ? 'Record Additional Income'
                        : 'កត់ត្រាចំណូលបន្ថែម'}
                </h3>
                <p className="text-[11px] text-slate-500 font-mono-num tabular-nums mt-0.5">
                  {isEn
                    ? `Rate: 1 USD = ${khrRate.toLocaleString()} KHR`
                    : `អត្រាប្តូរប្រាក់៖ 1 USD = ${khrRate.toLocaleString()} ៛`}
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setShowForm(false);
                  setEditingId(null);
                }}
                aria-label={isEn ? 'Close form' : 'បិទ'}
                className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Form Body */}
            <form onSubmit={handleSaveEntry} className="flex flex-col flex-1 min-h-0 min-w-0 w-full max-w-full overflow-hidden">
              <div className="p-4 sm:p-5 space-y-4 overflow-y-auto overflow-x-hidden overscroll-contain flex-1 min-w-0 w-full max-w-full">
                {/* Expense / Income Type Switch */}
                <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl gap-1 w-full min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      const first = EXPENSE_PRESETS[0];
                      setFormType('expense');
                      setFormCategory(isEn ? first.labelEn : first.labelKm);
                      if (!titleEditedManuallyRef.current || !formTitle.trim()) {
                        titleEditedManuallyRef.current = false;
                        setFormTitle(isEn ? first.defaultTitleEn : first.defaultTitleKm);
                      }
                    }}
                    className={`min-h-[44px] px-2.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors whitespace-nowrap flex items-center justify-center gap-1.5 ${
                      formType === 'expense' ? 'bg-rose-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ArrowDownRight className="w-4 h-4 shrink-0" />
                    <span>{isEn ? 'Expense (-)' : 'ចំណាយ (-)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const first = INCOME_PRESETS[0];
                      setFormType('income');
                      setFormCategory(isEn ? first.labelEn : first.labelKm);
                      if (!titleEditedManuallyRef.current || !formTitle.trim()) {
                        titleEditedManuallyRef.current = false;
                        setFormTitle(isEn ? first.defaultTitleEn : first.defaultTitleKm);
                      }
                    }}
                    className={`min-h-[44px] px-2.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors whitespace-nowrap flex items-center justify-center gap-1.5 ${
                      formType === 'income' ? 'bg-[#0D4A3E] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ArrowUpRight className="w-4 h-4 shrink-0" />
                    <span>{isEn ? 'Income (+)' : 'ចំណូល (+)'}</span>
                  </button>
                </div>

                {/* Hero Amount Box with Currency Toggle & Quick Chips */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 sm:p-3.5 space-y-2.5 min-w-0 w-full max-w-full overflow-hidden">
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <label className="text-xs font-bold text-slate-700 truncate">
                      {isEn ? 'Amount *' : 'ចំនួនទឹកប្រាក់ *'}
                    </label>
                    <div className="inline-flex rounded-xl bg-slate-200/70 p-0.5 text-xs font-bold shrink-0">
                      <button
                        type="button"
                        onClick={() => setFormCurrency('USD')}
                        className={`min-h-[34px] px-3 py-1 rounded-lg whitespace-nowrap transition-colors ${
                          formCurrency === 'USD' ? 'bg-white text-[#0D4A3E] shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        $ USD
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormCurrency('KHR')}
                        className={`min-h-[34px] px-3 py-1 rounded-lg whitespace-nowrap transition-colors ${
                          formCurrency === 'KHR' ? 'bg-white text-[#0D4A3E] shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        ៛ KHR
                      </button>
                    </div>
                  </div>

                  <div className="relative flex items-center min-w-0 w-full">
                    <span className="absolute left-3.5 text-base font-extrabold text-slate-400 pointer-events-none">
                      {formCurrency === 'USD' ? '$' : '៛'}
                    </span>
                    <input
                      ref={amountInputRef}
                      type="number"
                      inputMode="decimal"
                      step={formCurrency === 'KHR' ? '100' : '0.01'}
                      min={formCurrency === 'KHR' ? '100' : '0.01'}
                      required
                      value={formAmountRaw}
                      onChange={(e) => setFormAmountRaw(e.target.value)}
                      placeholder={formCurrency === 'KHR' ? '20000' : '12.50'}
                      className="w-full min-w-0 min-h-[50px] bg-white border border-slate-200 focus:border-[#0D4A3E] rounded-xl pl-9 pr-3 py-2.5 text-lg sm:text-base font-mono-num tabular-nums font-extrabold outline-none"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 min-w-0 w-full">
                    <div className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar py-0.5 min-w-0 flex-1">
                      {(formCurrency === 'USD' ? USD_QUICK_AMOUNTS : KHR_QUICK_AMOUNTS).map((presetAmt) => (
                        <button
                          key={presetAmt}
                          type="button"
                          onClick={() => setFormAmountRaw(String(presetAmt))}
                          className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-mono-num tabular-nums font-bold border whitespace-nowrap shrink-0 transition-colors ${
                            formAmountRaw === String(presetAmt)
                              ? 'bg-[#0D4A3E] border-[#0D4A3E] text-white'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {formCurrency === 'USD' ? `$${presetAmt}` : `${presetAmt.toLocaleString()}៛`}
                        </button>
                      ))}
                    </div>
                    {convertedPreviewUsd !== null && (
                      <span className="text-xs text-[#0D4A3E] font-bold font-mono-num tabular-nums whitespace-nowrap shrink-0">
                        ≈ ${convertedPreviewUsd.toFixed(2)}
                      </span>
                    )}
                    {convertedPreviewKhr !== null && (
                      <span className="text-xs text-slate-600 font-bold font-mono-num tabular-nums whitespace-nowrap shrink-0">
                        ≈ {convertedPreviewKhr.toLocaleString()} ៛
                      </span>
                    )}
                  </div>
                </div>

                {/* 1-Tap Quick Category Presets */}
                <div className="space-y-1.5 min-w-0 w-full max-w-full">
                  <p className="text-xs font-bold text-slate-700">
                    {isEn ? 'Quick Category (1-Tap)' : 'ជ្រើសរើសប្រភេទរហ័ស (ចុច ១ ដង)'}
                  </p>
                  <div className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar sm:flex-wrap pb-0.5 min-w-0 w-full max-w-full">
                    {activePresets.map((p) => {
                      const lbl = isEn ? p.labelEn : p.labelKm;
                      const isActive = formCategory === lbl;
                      return (
                        <button
                          key={p.labelEn}
                          type="button"
                          onClick={() => {
                            setFormCategory(lbl);
                            const wasAutoOrEmpty =
                              !titleEditedManuallyRef.current ||
                              !formTitle.trim() ||
                              EXPENSE_PRESETS.some(
                                (x) => x.defaultTitleKm === formTitle || x.defaultTitleEn === formTitle
                              ) ||
                              INCOME_PRESETS.some(
                                (x) => x.defaultTitleKm === formTitle || x.defaultTitleEn === formTitle
                              );
                            if (wasAutoOrEmpty) {
                              titleEditedManuallyRef.current = false;
                              setFormTitle(isEn ? p.defaultTitleEn : p.defaultTitleKm);
                            }
                            if (typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches) {
                              amountInputRef.current?.focus();
                            }
                          }}
                          className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                            isActive
                              ? formType === 'expense'
                                ? 'bg-rose-600 border-rose-600 text-white'
                                : 'bg-[#0D4A3E] border-[#0D4A3E] text-white'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Category & Description */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0 w-full">
                  <div className="min-w-0">
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      {isEn ? 'Category *' : 'ប្រភេទ / ក្រុម *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={formCategory}
                      onChange={(e) => setFormCategory(e.target.value)}
                      placeholder={isEn ? 'e.g. Milk & Coffee Beans' : 'ឧ. គ្រឿងផ្សំ / ទឹកកក'}
                      className="w-full min-w-0 min-h-[44px] border border-slate-200 focus:border-[#0D4A3E] rounded-xl px-3 py-2 text-xs outline-none"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      {isEn ? 'Description *' : 'បរិយាយ / មុខទំនិញ *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={formTitle}
                      onChange={(e) => {
                        const val = e.target.value;
                        titleEditedManuallyRef.current = val.trim().length > 0;
                        setFormTitle(val);
                      }}
                      placeholder={isEn ? 'e.g. Fresh milk 1 case' : 'ឧ. ទិញទឹកដោះគោ ១ កេស'}
                      className="w-full min-w-0 min-h-[44px] border border-slate-200 focus:border-[#0D4A3E] rounded-xl px-3 py-2 text-xs outline-none"
                    />
                  </div>
                </div>

                {/* Date & Payment Method */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0 w-full">
                  <div className="min-w-0">
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      {isEn ? 'Date' : 'កាលបរិច្ឆេទ'}
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => setFormDate(todayStr)}
                        className={`min-h-[42px] px-2 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap ${
                          formDate === todayStr
                            ? 'bg-[#E8F2EF] border-[#0D4A3E]/40 text-[#0D4A3E]'
                            : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        {isEn ? 'Today' : 'ថ្ងៃនេះ'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormDate(yesterdayStr)}
                        className={`min-h-[42px] px-2 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap ${
                          formDate === yesterdayStr
                            ? 'bg-[#E8F2EF] border-[#0D4A3E]/40 text-[#0D4A3E]'
                            : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        {isEn ? 'Yesterday' : 'ម្សិលមិញ'}
                      </button>
                      <input
                        type="date"
                        required
                        value={formDate}
                        onChange={(e) => setFormDate(e.target.value)}
                        className="col-span-2 sm:col-span-1 w-full min-w-0 min-h-[42px] border border-slate-200 focus:border-[#0D4A3E] rounded-xl px-2.5 py-1.5 text-xs font-mono-num outline-none bg-white"
                      />
                    </div>
                  </div>

                  <div className="min-w-0">
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      {isEn ? 'Payment Method' : 'វិធីទូទាត់'}
                    </label>
                    <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl min-w-0">
                      {(
                        [
                          ['Cash', isEn ? 'Cash' : 'សាច់ប្រាក់'],
                          ['KHQR / ABA', 'KHQR'],
                          ['Bank Transfer', isEn ? 'Bank' : 'ធនាគារ'],
                        ] as const
                      ).map(([val, lbl]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setFormPayment(val)}
                          className={`min-h-[36px] py-1.5 px-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                            formPayment === val ? 'bg-white text-[#0D4A3E] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Optional Note */}
                <div className="min-w-0">
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    {isEn ? 'Note (Optional)' : 'ចំណាំបន្ថែម (បើមាន)'}
                  </label>
                  <input
                    type="text"
                    value={formNote}
                    onChange={(e) => setFormNote(e.target.value)}
                    placeholder={isEn ? 'Supplier, receipt #...' : 'ឈ្មោះអ្នកផ្គត់ផ្គង់ ឬលេខវិក្កយបត្រ...'}
                    className="w-full min-w-0 min-h-[44px] border border-slate-200 focus:border-[#0D4A3E] rounded-xl px-3 py-2 text-xs outline-none"
                  />
                </div>
              </div>

              {/* Sticky Modal Footer Actions */}
              <div className="px-4 sm:px-5 pt-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] border-t border-slate-100 bg-white flex items-center gap-2 shrink-0 min-w-0 w-full">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setShowForm(false);
                    setEditingId(null);
                  }}
                  className="min-h-[48px] bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 rounded-xl text-xs font-bold whitespace-nowrap shrink-0"
                >
                  {isEn ? 'Cancel' : 'បោះបង់'}
                </button>
                {!editingId && (
                  <button
                    type="submit"
                    disabled={saving}
                    onClick={() => {
                      keepFormOpenAfterSaveRef.current = true;
                    }}
                    className="min-h-[48px] flex-1 min-w-0 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white px-2.5 rounded-xl text-xs font-bold whitespace-nowrap truncate"
                  >
                    {isEn ? 'Save & Next' : 'រក្សាទុក & បន្ត'}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  onClick={() => {
                    keepFormOpenAfterSaveRef.current = false;
                  }}
                  className="min-h-[48px] flex-1 min-w-0 bg-[#0D4A3E] hover:bg-[#09352C] disabled:opacity-60 text-white px-3 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                  <span className="truncate">
                    {editingId
                      ? isEn
                        ? 'Save Changes'
                        : 'រក្សាទុកការកែប្រែ'
                      : isEn
                        ? 'Save Entry'
                        : 'រក្សាទុក'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Period Selector & Order Revenue Scope Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-3.5 space-y-2.5 sm:space-y-3 min-w-0 w-full max-w-full overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 min-w-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto hide-scrollbar sm:flex-wrap w-full max-w-full min-w-0">
            {(
              [
                ['today', isEn ? 'Today' : 'ថ្ងៃនេះ'],
                ['7d', isEn ? '7 Days' : '៧ ថ្ងៃ'],
                ['month', isEn ? 'This Month' : 'ខែនេះ'],
                ['30d', isEn ? '30 Days' : '៣០ ថ្ងៃ'],
                ['all', isEn ? 'All Time' : 'ទាំងអស់'],
                ['custom', isEn ? 'Custom Dates' : 'កំណត់ថ្ងៃ'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPeriod(key)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  period === key
                    ? 'bg-white text-[#0D4A3E] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 text-xs">
            <label className="min-h-[42px] inline-flex items-center justify-center sm:justify-start gap-2 cursor-pointer bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 select-none">
              <input
                type="checkbox"
                checked={includeOrders}
                onChange={(e) => setIncludeOrders(e.target.checked)}
                className="accent-[#0D4A3E] w-4 h-4 shrink-0"
              />
              <span className="font-semibold text-slate-700 truncate">
                {isEn
                  ? `Orders (${periodOrders.length + periodArchivedOrderEntries.length})`
                  : `បូក Orders (${periodOrders.length + periodArchivedOrderEntries.length})`}
              </span>
            </label>

            {includeOrders && (
              <label className="min-h-[42px] inline-flex items-center justify-center sm:justify-start gap-2 cursor-pointer bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 select-none">
                <input
                  type="checkbox"
                  checked={verifiedOrdersOnly}
                  onChange={(e) => setVerifiedOrdersOnly(e.target.checked)}
                  className="accent-[#0D4A3E] w-4 h-4 shrink-0"
                />
                <span className="font-semibold text-slate-700 truncate">
                  {isEn ? 'Paid Only' : 'តែទូទាត់រួច'}
                </span>
              </label>
            )}
          </div>
        </div>

        {period === 'custom' && (
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-end gap-2.5 pt-2.5 border-t border-slate-100 text-xs">
            <div className="min-w-0">
              <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                {isEn ? 'From Date' : 'ចាប់ពីថ្ងៃ'}
              </label>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="w-full min-w-0 min-h-[42px] border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-mono-num outline-none bg-white"
              />
            </div>
            <div className="min-w-0">
              <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                {isEn ? 'To Date' : 'ដល់ថ្ងៃ'}
              </label>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="w-full min-w-0 min-h-[42px] border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-mono-num outline-none bg-white"
              />
            </div>
          </div>
        )}
      </div>

      {/* 4-Card Financial KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 gap-1">
            <span className="font-semibold truncate">{isEn ? 'Total Income' : 'ចំណូលសរុប'}</span>
            <TrendingUp className="w-4 h-4 text-emerald-700 shrink-0" />
          </div>
          <p className="text-xl sm:text-2xl font-extrabold font-mono-num tabular-nums text-emerald-700 mt-1">
            +${financialSummary.totalIncome.toFixed(2)}
          </p>
          <p className="text-[11px] text-slate-500 font-mono-num tabular-nums mt-1 leading-snug">
            {isEn
              ? `Orders $${financialSummary.orderIncome.toFixed(2)} · Book $${financialSummary.manualIncome.toFixed(2)}`
              : `Orders $${financialSummary.orderIncome.toFixed(2)} · ផ្សេង $${financialSummary.manualIncome.toFixed(2)}`}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 gap-1">
            <span className="font-semibold truncate">{isEn ? 'Total Expenses' : 'ចំណាយសរុប'}</span>
            <TrendingDown className="w-4 h-4 text-rose-600 shrink-0" />
          </div>
          <p className="text-xl sm:text-2xl font-extrabold font-mono-num tabular-nums text-rose-600 mt-1">
            -${financialSummary.totalExpense.toFixed(2)}
          </p>
          <p className="text-[11px] text-slate-500 font-mono-num tabular-nums mt-1 leading-snug">
            {financialSummary.expenseCount} {isEn ? 'entries' : 'លើក'} ·{' '}
            {Math.round(financialSummary.totalExpense * khrRate).toLocaleString()} ៛
          </p>
        </div>

        <div
          className={`col-span-2 lg:col-span-1 border rounded-2xl p-3.5 sm:p-4 ${
            financialSummary.netProfit >= 0
              ? 'bg-emerald-50/70 border-emerald-200'
              : 'bg-rose-50/70 border-rose-200'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-slate-700 font-semibold">
            <span>{isEn ? 'Net Profit / Loss' : 'ចំណេញ / ខាតសុទ្ធ'}</span>
            <span
              className={`text-[11px] font-bold ${
                financialSummary.netProfit >= 0 ? 'text-emerald-800' : 'text-rose-700'
              }`}
            >
              {financialSummary.netProfit >= 0
                ? isEn
                  ? 'Profit'
                  : 'ចំណេញ'
                : isEn
                  ? 'Loss'
                  : 'ខាត'}
            </span>
          </div>
          <div className="flex items-baseline justify-between lg:block gap-2 mt-1">
            <p
              className={`text-2xl font-extrabold font-mono-num tabular-nums ${
                financialSummary.netProfit >= 0 ? 'text-emerald-800' : 'text-rose-700'
              }`}
            >
              {financialSummary.netProfit >= 0 ? '+' : '-'}${Math.abs(financialSummary.netProfit).toFixed(2)}
            </p>
            <p className="text-[11px] text-slate-600 font-mono-num tabular-nums lg:mt-1 text-right lg:text-left">
              {isEn ? 'Margin' : 'អត្រា'} {financialSummary.marginPercent.toFixed(1)}% ·{' '}
              {Math.round(financialSummary.netProfit * khrRate).toLocaleString()} ៛
            </p>
          </div>
        </div>

        <div className="col-span-2 lg:col-span-1 bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-semibold">{isEn ? 'Wallet Balance' : 'សមតុល្យតាមកាបូប'}</span>
            <Wallet className="w-4 h-4 text-slate-600 shrink-0" />
          </div>
          <div
            className={`mt-2 grid ${
              financialSummary.bankNet !== 0 ? 'grid-cols-3' : 'grid-cols-2'
            } lg:grid-cols-1 gap-2 lg:gap-1 text-xs font-mono-num tabular-nums`}
          >
            <div className="bg-slate-50 lg:bg-transparent rounded-xl p-2 lg:p-0 flex flex-col lg:flex-row lg:items-center lg:justify-between">
              <span className="text-[11px] lg:text-xs text-slate-500 lg:text-slate-600 font-sans">
                {isEn ? 'Cash' : 'សាច់ប្រាក់'}
              </span>
              <span className={`font-bold mt-0.5 lg:mt-0 ${financialSummary.cashNet >= 0 ? 'text-slate-900' : 'text-rose-600'}`}>
                ${financialSummary.cashNet.toFixed(2)}
              </span>
            </div>
            <div className="bg-slate-50 lg:bg-transparent rounded-xl p-2 lg:p-0 flex flex-col lg:flex-row lg:items-center lg:justify-between">
              <span className="text-[11px] lg:text-xs text-slate-500 lg:text-slate-600 font-sans">KHQR / ABA</span>
              <span className={`font-bold mt-0.5 lg:mt-0 ${financialSummary.khqrNet >= 0 ? 'text-slate-900' : 'text-rose-600'}`}>
                ${financialSummary.khqrNet.toFixed(2)}
              </span>
            </div>
            {financialSummary.bankNet !== 0 && (
              <div className="bg-slate-50 lg:bg-transparent rounded-xl p-2 lg:p-0 flex flex-col lg:flex-row lg:items-center lg:justify-between">
                <span className="text-[11px] lg:text-xs text-slate-500 lg:text-slate-600 font-sans">
                  {isEn ? 'Bank' : 'ធនាគារ'}
                </span>
                <span className={`font-bold mt-0.5 lg:mt-0 ${financialSummary.bankNet >= 0 ? 'text-slate-900' : 'text-rose-600'}`}>
                  ${financialSummary.bankNet.toFixed(2)}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Organized Summary & Category Analysis (Collapsible) */}
      {periodLedgerRows.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAnalytics((v) => !v)}
            className="w-full min-h-[46px] px-3.5 sm:px-4 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-slate-700 hover:bg-slate-50 text-left"
          >
            <span className="truncate">
              {isEn
                ? `Summary Breakdown · ${dateRange.label}`
                : `សង្ខេបតាមប្រភេទ និងសមាមាត្រ · ${dateRange.label}`}
            </span>
            {showAnalytics ? (
              <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
            )}
          </button>

          {showAnalytics && (
            <div className="p-3.5 sm:p-4 pt-2.5 border-t border-slate-100 grid lg:grid-cols-2 gap-4 sm:gap-5">
              {/* Left: Cashflow Ratio */}
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <h3 className="font-bold text-slate-900">
                    {isEn ? 'Income vs. Expense Ratio' : 'សមាមាត្រចំណូល និងចំណាយ'}
                  </h3>
                  <span className="text-slate-500 font-mono-num tabular-nums">
                    {incomePct}% / {100 - incomePct}%
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-rose-100 overflow-hidden flex">
                  <div
                    className="h-full bg-[#0D4A3E] transition-all"
                    style={{ width: `${Math.min(100, Math.max(0, incomePct))}%` }}
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1 text-[11px]">
                  <div className="min-w-0">
                    <p className="text-slate-500 truncate">{isEn ? 'Order Sales' : 'លក់ Orders'}</p>
                    <p className="font-bold font-mono-num tabular-nums text-[#0D4A3E]">
                      ${financialSummary.orderIncome.toFixed(2)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-slate-500 truncate">{isEn ? 'Book Income' : 'ចំណូលបន្ថែម'}</p>
                    <p className="font-bold font-mono-num tabular-nums text-emerald-700">
                      ${financialSummary.manualIncome.toFixed(2)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-slate-500 truncate">{isEn ? 'Expenses' : 'ចំណាយសរុប'}</p>
                    <p className="font-bold font-mono-num tabular-nums text-rose-600">
                      ${financialSummary.totalExpense.toFixed(2)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Right: Clickable Category Breakdown (Expense / Income Switch) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex p-1 bg-slate-100 rounded-xl text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setBreakdownTab('expense')}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg whitespace-nowrap shrink-0 ${
                        breakdownTab === 'expense' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      {isEn ? 'Top Expenses' : 'ក្រុមចំណាយ'} ({financialSummary.expenseCategories.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setBreakdownTab('income')}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg whitespace-nowrap shrink-0 ${
                        breakdownTab === 'income' ? 'bg-white text-[#0D4A3E] shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      {isEn ? 'Income Sources' : 'ប្រភពចំណូល'} ({financialSummary.incomeCategories.length})
                    </button>
                  </div>
                  {categoryFilter !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setCategoryFilter('all')}
                      className="min-h-[34px] px-2 text-[11px] font-semibold text-[#0D4A3E] hover:underline whitespace-nowrap shrink-0"
                    >
                      {isEn ? 'Clear' : 'ទាំងអស់'}
                    </button>
                  )}
                </div>

                {activeCategoryBreakdown.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2">
                    {breakdownTab === 'expense'
                      ? isEn
                        ? 'No expenses recorded in this period yet.'
                        : 'មិនទាន់មានចំណាយក្នុងរយៈពេលនេះទេ។'
                      : isEn
                        ? 'No income recorded in this period yet.'
                        : 'មិនទាន់មានចំណូលក្នុងរយៈពេលនេះទេ។'}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {activeCategoryBreakdown.slice(0, 4).map((cat) => {
                      const pct =
                        activeCategoryTotal > 0 ? Math.round((cat.total / activeCategoryTotal) * 100) : 0;
                      const isSelected = categoryFilter === cat.category;
                      return (
                        <button
                          key={cat.category}
                          type="button"
                          onClick={() => setCategoryFilter(isSelected ? 'all' : cat.category)}
                          className={`w-full min-h-[42px] text-left space-y-1 text-xs rounded-xl px-2.5 py-1.5 transition-colors ${
                            isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-semibold text-slate-700">
                              {cat.category} · <span className="text-slate-400 font-normal">{cat.count}x</span>
                            </span>
                            <span
                              className={`font-mono-num tabular-nums font-bold shrink-0 ${
                                breakdownTab === 'expense' ? 'text-rose-600' : 'text-emerald-700'
                              }`}
                            >
                              ${cat.total.toFixed(2)} ({pct}%)
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                breakdownTab === 'expense' ? 'bg-rose-500' : 'bg-[#0D4A3E]'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Organized Ledger Book (Filters + Date-Grouped or Flat View) */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {/* Search & Filter Toolbar */}
        <div className="p-3 sm:p-3.5 border-b border-slate-200 space-y-2.5">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isEn ? 'Search description, category, note...' : 'ស្វែងរកតាមបរិយាយ ក្រុម ឬចំណាំ...'}
                className="w-full min-h-[44px] border border-slate-200 focus:border-[#0D4A3E] rounded-xl pl-9 pr-9 py-2 text-xs outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={isEn ? 'Clear search' : 'សម្អាត'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
              {/* Type Filter */}
              <div className="grid grid-cols-3 sm:inline-flex p-1 bg-slate-100 rounded-xl gap-0.5">
                {(
                  [
                    ['all', isEn ? 'All' : 'ទាំងអស់'],
                    ['income', isEn ? 'Income' : 'ចំណូល'],
                    ['expense', isEn ? 'Expense' : 'ចំណាយ'],
                  ] as const
                ).map(([tKey, tLabel]) => (
                  <button
                    key={tKey}
                    type="button"
                    onClick={() => setTypeFilter(tKey)}
                    className={`min-h-[38px] px-2.5 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                      typeFilter === tKey ? 'bg-white text-[#0D4A3E] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tLabel}
                  </button>
                ))}
              </div>

              {/* Source Filter */}
              <div className="grid grid-cols-3 sm:inline-flex p-1 bg-slate-100 rounded-xl gap-0.5">
                {(
                  [
                    ['all', isEn ? 'All Sources' : 'គ្រប់ប្រភព'],
                    ['manual', isEn ? 'Book' : 'សៀវភៅដៃ'],
                    ['order', isEn ? 'Orders' : 'ពី Orders'],
                  ] as const
                ).map(([sKey, sLabel]) => (
                  <button
                    key={sKey}
                    type="button"
                    onClick={() => setSourceFilter(sKey)}
                    className={`min-h-[38px] px-2.5 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                      sourceFilter === sKey ? 'bg-white text-[#0D4A3E] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {sLabel}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:flex items-center gap-2">
                {/* Category Dropdown */}
                <div className="relative flex items-center min-w-0">
                  <Filter className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="w-full sm:w-auto sm:max-w-[190px] min-h-[42px] border border-slate-200 rounded-xl pl-8 pr-2.5 py-2 text-xs font-semibold text-slate-700 bg-white outline-none truncate"
                  >
                    <option value="all">{isEn ? 'All Categories' : 'គ្រប់ប្រភេទ'}</option>
                    {availableCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Group by Date Toggle */}
                <button
                  type="button"
                  onClick={() => setGroupByDate((v) => !v)}
                  className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap shrink-0 ${
                    groupByDate
                      ? 'bg-[#E8F2EF] border-[#0D4A3E]/30 text-[#0D4A3E]'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {groupByDate
                    ? isEn
                      ? 'Grouped by Day'
                      : 'បែងចែកតាមថ្ងៃ'
                    : isEn
                      ? 'Flat List'
                      : 'តារាងរួម'}
                </button>
              </div>
            </div>
          </div>

          {hasActiveLedgerFilters && (
            <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
              <span className="font-mono-num tabular-nums">
                {isEn ? `Showing ${filteredRows.length} entries` : `កំពុងបង្ហាញ ${filteredRows.length} ប្រតិបត្តិការ`}
              </span>
              <button
                type="button"
                onClick={resetLedgerFilters}
                className="font-bold text-[#0D4A3E] hover:underline whitespace-nowrap shrink-0"
              >
                {isEn ? 'Reset filters' : 'សម្អាតតម្រង'}
              </button>
            </div>
          )}
        </div>

        {/* Loading State */}
        {loading && entries.length === 0 ? (
          <div className="p-4 space-y-2.5">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-12 rounded-xl bg-slate-100 animate-pulse" />
            ))}
          </div>
        ) : filteredRows.length === 0 ? (
          /* Empty State */
          <div className="p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
              <BookOpen className="w-6 h-6" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <p className="text-sm font-bold text-slate-800">
                {hasActiveLedgerFilters
                  ? isEn
                    ? 'No matching entries for current filters'
                    : 'មិនមានទិន្នន័យត្រូវនឹងតម្រងទេ'
                  : isEn
                    ? 'No financial entries found'
                    : 'មិនទាន់មានទិន្នន័យចំណូល ឬចំណាយទេ'}
              </p>
              <p className="text-xs text-slate-500">
                {hasActiveLedgerFilters
                  ? isEn
                    ? 'Clear search or switch filters to view all recorded entries.'
                    : 'សូមសម្អាតតម្រង ឬប្តូររយៈពេលដើម្បីមើលប្រតិបត្តិការទាំងអស់។'
                  : isEn
                    ? 'Start logging daily expenses (beans, milk, ice, rent) or extra income to see live net profit and download Excel tables.'
                    : 'ចាប់ផ្តើមកត់ត្រាចំណាយប្រចាំថ្ងៃ (គ្រឿងផ្សំ ទឹកកក ភ្លើង ជួលតូប) ឬចំណូលផ្សេងៗ ដើម្បីតាមដានចំណេញសុទ្ធ និងទាញយកតារាង Excel។'}
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {hasActiveLedgerFilters ? (
                <button
                  type="button"
                  onClick={resetLedgerFilters}
                  className="min-h-[44px] bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-4 py-2 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <span>{isEn ? 'Reset Filters' : 'បង្ហាញទិន្នន័យទាំងអស់'}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => openNewForm('expense')}
                    className="min-h-[44px] bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-4 py-2 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Log First Expense' : 'កត់ត្រាចំណាយដំបូង'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openNewForm('income')}
                    className="min-h-[44px] bg-[#0D4A3E] hover:bg-[#09352C] text-white text-xs font-bold px-4 py-2 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Log Income' : 'កត់ត្រាចំណូល'}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                    <th className="py-2.5 px-3.5 whitespace-nowrap">{isEn ? 'Date' : 'កាលបរិច្ឆេទ'}</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">{isEn ? 'Type' : 'ប្រភេទ'}</th>
                    <th className="py-2.5 px-3">{isEn ? 'Category & Description' : 'ក្រុម និងបរិយាយ'}</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">{isEn ? 'Method & Source' : 'វិធីទូទាត់ & ប្រភព'}</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">{isEn ? 'Amount ($ / ៛)' : 'ទឹកប្រាក់ ($ / ៛)'}</th>
                    <th className="py-2.5 px-3.5 text-right whitespace-nowrap">{isEn ? 'Actions' : 'សកម្មភាព'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {groupByDate
                    ? groupedByDate.map((grp) => (
                        <React.Fragment key={grp.date}>
                          <tr className="bg-slate-50/90 border-y border-slate-200">
                            <td colSpan={3} className="py-2 px-3.5 font-bold text-slate-800">
                              <span className="font-mono-num tabular-nums">
                                {formatDateGroupLabel(grp.date, todayStr, yesterdayStr, isEn)}
                              </span>
                              <span className="text-slate-400 font-normal ml-2">
                                ({grp.rows.length} {isEn ? 'items' : 'មុខ'})
                              </span>
                            </td>
                            <td colSpan={3} className="py-2 px-3.5 text-right font-mono-num tabular-nums whitespace-nowrap">
                              <span className="text-emerald-700 font-semibold">+${grp.income.toFixed(2)}</span>
                              <span className="text-slate-300 mx-2">·</span>
                              <span className="text-rose-600 font-semibold">-${grp.expense.toFixed(2)}</span>
                              <span className="text-slate-300 mx-2">·</span>
                              <span className={`font-bold ${grp.net >= 0 ? 'text-slate-900' : 'text-rose-700'}`}>
                                {isEn ? 'Net ' : 'សុទ្ធ '}
                                {grp.net >= 0 ? '+' : '-'}${Math.abs(grp.net).toFixed(2)}
                              </span>
                            </td>
                          </tr>
                          {grp.rows.map((row) => renderDesktopRow(row))}
                        </React.Fragment>
                      ))
                    : filteredRows.map((row) => renderDesktopRow(row))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 border-t-2 border-slate-200 font-bold text-xs">
                    <td colSpan={4} className="py-3 px-3.5 text-slate-700">
                      {isEn
                        ? `Filtered Totals (${filteredRows.length} entries)`
                        : `សរុបតាមតម្រង (${filteredRows.length} ប្រតិបត្តិការ)`}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-num tabular-nums whitespace-nowrap">
                      <span className="text-emerald-700">+${filteredTotals.inc.toFixed(2)}</span>
                      <span className="text-slate-300 mx-1.5">/</span>
                      <span className="text-rose-600">-${filteredTotals.exp.toFixed(2)}</span>
                    </td>
                    <td
                      className={`py-3 px-3.5 text-right font-mono-num tabular-nums whitespace-nowrap ${
                        filteredTotals.net >= 0 ? 'text-emerald-800' : 'text-rose-700'
                      }`}
                    >
                      {isEn ? 'Net: ' : 'សុទ្ធ៖ '}
                      {filteredTotals.net >= 0 ? '+' : '-'}${Math.abs(filteredTotals.net).toFixed(2)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Mobile Grouped / Flat List */}
            <div className="md:hidden divide-y divide-slate-200">
              {groupByDate
                ? groupedByDate.map((grp) => (
                    <div key={grp.date} className="divide-y divide-slate-100">
                      <div className="px-3.5 py-2.5 bg-slate-50 flex flex-wrap items-center justify-between gap-1.5 text-xs">
                        <span className="font-bold text-slate-800 font-mono-num tabular-nums">
                          {formatDateGroupLabel(grp.date, todayStr, yesterdayStr, isEn)}
                          <span className="text-slate-400 font-normal ml-1.5">
                            ({grp.rows.length})
                          </span>
                        </span>
                        <span className="font-mono-num tabular-nums whitespace-nowrap text-[11px]">
                          <span className="text-emerald-700 font-bold">+${grp.income.toFixed(2)}</span>
                          <span className="text-slate-300 mx-1.5">·</span>
                          <span className="text-rose-600 font-bold">-${grp.expense.toFixed(2)}</span>
                        </span>
                      </div>
                      {grp.rows.map((row) => renderMobileCard(row))}
                    </div>
                  ))
                : filteredRows.map((row) => renderMobileCard(row))}

              {/* Mobile Filtered Totals Footer */}
              <div className="p-3.5 bg-slate-50 space-y-1.5 text-xs font-bold">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-700">
                    {isEn ? `Total (${filteredRows.length})` : `សរុប (${filteredRows.length} មុខ)`}
                  </span>
                  <span
                    className={`font-mono-num tabular-nums ${
                      filteredTotals.net >= 0 ? 'text-emerald-800' : 'text-rose-700'
                    }`}
                  >
                    {isEn ? 'Net ' : 'សុទ្ធ '}
                    {filteredTotals.net >= 0 ? '+' : '-'}${Math.abs(filteredTotals.net).toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono-num tabular-nums pt-1 border-t border-slate-200/80">
                  <span className="text-emerald-700">
                    {isEn ? 'In:' : 'ចំណូល៖'} +${filteredTotals.inc.toFixed(2)}
                  </span>
                  <span className="text-rose-600">
                    {isEn ? 'Out:' : 'ចំណាយ៖'} -${filteredTotals.exp.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

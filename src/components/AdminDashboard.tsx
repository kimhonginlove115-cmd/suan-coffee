import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  Banknote,
  BarChart3,
  BellRing,
  Check,
  CheckCircle2,
  CheckSquare,
  ClipboardList,
  Clock,
  Coffee,
  Columns3,
  Copy,
  DollarSign,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Gift,
  Globe,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Loader2,
  Lock,
  MessageSquare,
  Mic,
  Minus,
  Pencil,
  Play,
  Plus,
  Printer,
  QrCode,
  ReceiptText,
  RotateCcw,
  Search,
  Send,
  Share2,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Square,
  Star,
  Trash2,
  Truck,
  Users,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import { AdminFinanceTab } from './AdminFinanceTab';
import type {
  AdminSecretsConfig,
  AppLang,
  CategoryPreset,
  DeliveryMode,
  DriverInfo,
  FinanceEntry,
  ItemType,
  Member,
  MenuItem,
  Order,
  OrderStatus,
  ShopReview,
  ShopSettings,
  Topping,
} from '../types';
import {
  CAFE_ASSETS,
  DEFAULT_CATEGORY_PRESETS,
  DEFAULT_MENU,
  compressImageFile,
  fetchWithTimeout,
  getDiscountedPrice,
  getFirebaseBase,
  getShopScheduleStatus,
  handleImgFallback,
  resolveAssetUrl,
} from '../utils/cafeUtils';
import {
  CATEGORY_PRESETS,
  MENU_PRESET_TEMPLATES,
  getMenuCategoryLabel,
  getMenuName,
  getOrderStatusText,
  getToppingName,
} from '../utils/i18n';
import {
  buildDynamicKhqr,
  decodeKhqrFromImageFile,
  extractKhqrSummary,
  isValidEmvKhqr,
} from '../utils/khqr';
import { printReceiptDocument, saveOrShareReceiptPng } from '../utils/receiptPrint';
import {
  announceNewOrderVoice,
  buildOrderAnnouncementText,
  playAdminAlertSound,
  playOrderConfirmedSound,
  playUnpaidVoiceAlert,
  stopUnpaidVoiceAlert,
  unlockAudio,
  type OrderVoiceName,
  type OrderVoicePace,
} from '../utils/sound';
import { exportSalesWorkbookXlsx } from '../utils/excelExport';

interface PendingKhqrSession {
  id: string;
  billNumber: string;
  expectedAmountUsd: number;
  expectedAmount: number;
  currency: 'USD' | 'KHR';
  status: 'pending' | 'awaiting_owner';
  transactionRef?: string;
  customerName?: string;
  customerPhone?: string;
  slipImg?: string;
  createdAt: number;
  expiresAt: number;
}

interface PinModalProps {
  lang?: AppLang;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (adminToken: string) => void;
}

export function AdminPinModal({ lang = 'km', isOpen, onClose, onSuccess }: PinModalProps) {
  const isEn = lang === 'en';
  const shouldReduceMotion = useReducedMotion();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPin('');
      setError('');
      setLoading(false);
    }
  }, [isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError('');
    setLoading(true);
    try {
      const res = await fetchWithTimeout(
        '/api/admin/verify-pin',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin: pin.trim() }),
        },
        10000
      );
      const data = await res.json();
      if (data.ok && data.adminToken) {
        onSuccess(data.adminToken);
      } else {
        setError(data.error || (isEn ? 'Incorrect PIN!' : 'PIN មិនត្រឹមត្រូវ!'));
      }
    } catch {
      setError(
        isEn
          ? 'Could not reach server to verify PIN'
          : 'មិនអាចភ្ជាប់ទៅ Server ដើម្បីផ្ទៀងផ្ទាត់ PIN បានទេ'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-[70] flex items-center justify-center p-4"
        >
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: 12, scale: 0.96 }}
            transition={{ type: 'spring', damping: 28, stiffness: 360 }}
            className="bg-white w-full max-w-xs rounded-3xl p-6 text-center shadow-2xl"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#E8F2EF] text-[#0D4A3E] flex items-center justify-center mx-auto mb-2">
              <Lock className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-lg text-slate-900">
              {isEn ? 'Shop Owner Login' : 'ចូលគ្រប់គ្រងហាង'}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {isEn ? 'Enter owner PIN ' : 'បញ្ចូលលេខកូដ PIN ម្ចាស់ហាង '}
              <span className="text-[#0D4A3E] font-bold">
                {isEn ? '(Default: 1234)' : '(កូដដំបូង: 1234)'}
              </span>
            </p>
            <form onSubmit={handleSubmit} className="mt-4 space-y-3">
              <input
                type="password"
                inputMode="numeric"
                autoFocus
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="••••"
                className="w-full text-center text-2xl tracking-[0.5em] font-mono-num font-bold border-2 border-slate-200 focus:border-[#0D4A3E] rounded-2xl py-2.5 outline-none"
              />
              {error && <p className="text-xs text-red-600 font-bold">{error}</p>}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 bg-slate-100 py-2.5 rounded-xl text-xs font-bold text-slate-700"
                >
                  {isEn ? 'Cancel' : 'បោះបង់'}
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 bg-[#0D4A3E] text-white py-2.5 rounded-xl text-xs font-bold"
                >
                  {loading ? '...' : isEn ? 'Unlock' : 'ចូល'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface SyncResult {
  ok: boolean;
  persistent: boolean;
  reauth?: boolean;
}

interface AdminDashboardProps {
  lang?: AppLang;
  onChangeLang?: (lang: AppLang) => void;
  adminToken: string | null;
  serverPersistent?: boolean;
  menuItems: MenuItem[];
  toppings: Topping[];
  orders: Order[];
  financeEntries?: FinanceEntry[];
  onFinanceEntriesChange?: (next: FinanceEntry[]) => void;
  shopReviews?: ShopReview[];
  members: Member[];
  shopSettings: ShopSettings;
  onExit: () => void;
  onRequireReauth: () => void;
  onUpdateShopSettings: (next: ShopSettings) => Promise<SyncResult | void> | void;
  onUpdateMenu: (next: MenuItem[]) => Promise<SyncResult | void> | void;
  onUpdateToppings: (next: Topping[]) => Promise<SyncResult | void> | void;
  onUpdateOrderStatus: (orderId: string, status: OrderStatus) => void;
  onUpdateOrderDriverInfo: (orderId: string, info: DriverInfo, nextStatus?: OrderStatus) => void;
  onMarkOrderPaid: (orderId: string) => Promise<void> | void;
  onSendUnpaidVoiceAlert: (order: Order) => Promise<void> | void;
  onSendOrderToTelegram?: (orderId: string) => Promise<boolean> | void;
  onDeleteOrder: (orderId: string, options?: { keepIncome?: boolean }) => Promise<void> | void;
  onDeleteReview?: (reviewId: string) => Promise<void> | void;
  onClearCompletedOrders: () => void;
  onOpenDriverConsole: (orderId: string) => void;
  onOpenDriverPortal: () => void;
  onOpenShopMapPicker: () => void;
  onOpenTableView: (tableNum: number) => void;
  onToast: (msg: string) => void;
}

type AdminTab = 'orders' | 'finance' | 'feedback' | 'menu' | 'qr' | 'members' | 'settings';

const EMPTY_SECRETS: AdminSecretsConfig = {
  adminPin: '1234',
  botToken: '',
  chatId: '',
  bakongToken: '',
  bakongProxyUrl: '',
  telegramGatewayToken: '',
  twilioAccountSid: '',
  twilioAuthToken: '',
  twilioFromNumber: '',
  smsWebhookUrl: '',
  smsWebhookApiKey: '',
};

const STOCK_IMAGE_CHOICES: Array<{ labelKm: string; labelEn: string; url: string }> = [
  { labelKm: 'ឡាតេ', labelEn: 'Iced Latte', url: CAFE_ASSETS.icedLatte },
  { labelKm: 'ម៉ាត់ឆា', labelEn: 'Matcha', url: CAFE_ASSETS.ujiMatcha },
  { labelKm: 'តែគុជ', labelEn: 'Milk Tea', url: CAFE_ASSETS.brownSugar },
  { labelKm: 'មីហឹរ', labelEn: 'Noodles', url: CAFE_ASSETS.spicyNoodles },
  { labelKm: 'នំក្រូសង់', labelEn: 'Croissant', url: CAFE_ASSETS.butterCroissant },
];

export function AdminDashboard({
  lang = 'km',
  onChangeLang,
  adminToken,
  serverPersistent = true,
  menuItems,
  toppings,
  orders,
  financeEntries = [],
  onFinanceEntriesChange,
  shopReviews = [],
  members,
  shopSettings,
  onExit,
  onRequireReauth,
  onUpdateShopSettings,
  onUpdateMenu,
  onUpdateToppings,
  onUpdateOrderStatus,
  onUpdateOrderDriverInfo,
  onMarkOrderPaid,
  onSendUnpaidVoiceAlert,
  onSendOrderToTelegram,
  onDeleteOrder,
  onDeleteReview,
  onClearCompletedOrders,
  onOpenDriverConsole,
  onOpenDriverPortal,
  onOpenShopMapPicker,
  onOpenTableView,
  onToast,
}: AdminDashboardProps) {
  const isEn = lang === 'en';
  const shouldReduceMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState<AdminTab>('orders');
  const [orderViewMode, setOrderViewMode] = useState<'board' | 'grid'>('board');
  const [posClock, setPosClock] = useState<string>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );
  const [orderFilter, setOrderFilter] = useState<'All' | 'Unpaid' | OrderStatus>('All');
  const [orderTypeFilter, setOrderTypeFilter] = useState<'all' | 'dinein' | 'delivery'>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [checkedPrepItems, setCheckedPrepItems] = useState<Record<string, boolean>>({});
  const [expandedDriverOrderIds, setExpandedDriverOrderIds] = useState<Record<string, boolean>>({});
  const [showVoiceControls, setShowVoiceControls] = useState(false);
  const [showCompletedDrawer, setShowCompletedDrawer] = useState(false);
  const [soundPrimed, setSoundPrimed] = useState(false);
  const [voiceOrdersEnabled, setVoiceOrdersEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('cafe_admin_voice_orders_v1');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [orderVoiceName, setOrderVoiceName] = useState<OrderVoiceName>(() => {
    try {
      const saved = localStorage.getItem('cafe_admin_voice_name_v1');
      return saved === 'Charon' || saved === 'Puck' ? saved : 'Kore';
    } catch {
      return 'Kore';
    }
  });
  const [orderVoicePace, setOrderVoicePace] = useState<OrderVoicePace>(() => {
    try {
      const saved = localStorage.getItem('cafe_admin_voice_pace_v1');
      return saved === 'normal' ? 'normal' : 'clear';
    } catch {
      return 'clear';
    }
  });
  const [showCounterOpsDrawer, setShowCounterOpsDrawer] = useState(false);
  const [speakingOrderId, setSpeakingOrderId] = useState<string | null>(null);
  const seenOrderIdsRef = useRef<Set<string> | null>(null);
  const [confirmDeleteOrderId, setConfirmDeleteOrderId] = useState<string | null>(null);
  const [confirmClearCompleted, setConfirmClearCompleted] = useState(false);
  const [showChecklist, setShowChecklist] = useState(false);
  const [viewingReceiptOrderId, setViewingReceiptOrderId] = useState<string | null>(null);
  const [receiptPngFallback, setReceiptPngFallback] = useState('');
  const [savingReceiptPng, setSavingReceiptPng] = useState(false);
  const [sendingTgOrderId, setSendingTgOrderId] = useState<string | null>(null);

  // Inline driver assignment draft per order
  const [driverDrafts, setDriverDrafts] = useState<Record<string, { name: string; phone: string }>>({});

  // Menu form state (bilingual + featured + category + optional stockQty)
  const [editId, setEditId] = useState<string>('');
  const [itemType, setItemType] = useState<ItemType>('drink');
  const [itemName, setItemName] = useState('');
  const [itemNameEn, setItemNameEn] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemDiscount, setItemDiscount] = useState('0');
  const [itemStockQty, setItemStockQty] = useState('');
  const [itemCat, setItemCat] = useState('');
  const [itemCatEn, setItemCatEn] = useState('');
  const [itemImg, setItemImg] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [itemDescEn, setItemDescEn] = useState('');
  const [itemAvailable, setItemAvailable] = useState(true);
  const [itemFeatured, setItemFeatured] = useState(false);

  // Preset menu selector & menu list filters / bulk selection / delete undo
  const [showPresetPicker, setShowPresetPicker] = useState(false);
  const [selectedPresetIds, setSelectedPresetIds] = useState<string[]>([]);
  const [menuSearch, setMenuSearch] = useState('');
  const [menuTypeFilter, setMenuTypeFilter] = useState<'all' | ItemType>('all');
  const [menuCatFilter, setMenuCatFilter] = useState<string>('All');
  const [selectedMenuIds, setSelectedMenuIds] = useState<string[]>([]);
  const [confirmDeleteMenuId, setConfirmDeleteMenuId] = useState<string | null>(null);
  const [lastDeletedMenuItem, setLastDeletedMenuItem] = useState<{ item: MenuItem; index: number } | null>(null);
  const [confirmRestoreDefaults, setConfirmRestoreDefaults] = useState(false);

  // Topping form state (bilingual + inline editing)
  const [newTopName, setNewTopName] = useState('');
  const [newTopNameEn, setNewTopNameEn] = useState('');
  const [newTopPrice, setNewTopPrice] = useState('');
  const [editingToppingId, setEditingToppingId] = useState<string | null>(null);
  const [editTopName, setEditTopName] = useState('');
  const [editTopNameEn, setEditTopNameEn] = useState('');
  const [editTopPrice, setEditTopPrice] = useState('');

  // QR generator state (persisted via shopSettings.tableCount)
  const [qrTableCount, setQrTableCount] = useState(() =>
    Math.min(100, Math.max(1, Number(shopSettings.tableCount) || 10))
  );
  const [qrBaseUrl, setQrBaseUrl] = useState(() =>
    typeof window !== 'undefined' && window.location.href.startsWith('http')
      ? window.location.href.split('?')[0]
      : ''
  );
  const [qrWifiText, setQrWifiText] = useState('Free Wi-Fi: 12345678');
  const [qrDataUrls, setQrDataUrls] = useState<Record<number, string>>({});

  // Settings & server secrets draft
  const [draft, setDraft] = useState<ShopSettings>(shopSettings);
  const [secrets, setSecrets] = useState<AdminSecretsConfig>(EMPTY_SECRETS);
  const [serverMembers, setServerMembers] = useState<Member[]>(members);
  const [savingSettings, setSavingSettings] = useState(false);
  const [testingTelegram, setTestingTelegram] = useState(false);
  const [tgTestResult, setTgTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [testingBakong, setTestingBakong] = useState(false);
  const [bakongTestResult, setBakongTestResult] = useState<{
    ok: boolean;
    geoBlocked?: boolean;
    message: string;
  } | null>(null);
  const [showBakongToken, setShowBakongToken] = useState(false);
  const [khqrPreviewUrl, setKhqrPreviewUrl] = useState('');
  const [generatingQRs, setGeneratingQRs] = useState(false);
  const [confirmClearMenu, setConfirmClearMenu] = useState(false);
  const [decodingKhqr, setDecodingKhqr] = useState(false);
  const [previewSlipUrl, setPreviewSlipUrl] = useState<string | null>(null);
  const [pendingKhqrSessions, setPendingKhqrSessions] = useState<PendingKhqrSession[]>([]);
  const [decidingSessionId, setDecidingSessionId] = useState<string | null>(null);
  const [reportRange, setReportRange] = useState<'today' | '7d' | '30d' | 'all'>('today');
  const [showSalesReport, setShowSalesReport] = useState(false);
  const [adjustingMemberId, setAdjustingMemberId] = useState<string | null>(null);
  const seenPendingPayIdsRef = useRef<Set<string>>(new Set());
  const menuFormRef = useRef<HTMLDivElement | null>(null);
  const menuListRef = useRef<HTMLDivElement | null>(null);

  // Customizable category presets state
  const [newCatKm, setNewCatKm] = useState('');
  const [newCatEn, setNewCatEn] = useState('');
  const [savingCategoryPresets, setSavingCategoryPresets] = useState(false);

  // Unpaid walk-away voice alert studio & auto watcher
  const [showVoiceStudio, setShowVoiceStudio] = useState(false);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceTextDraft, setVoiceTextDraft] = useState(shopSettings.unpaidVoiceAlertText || '');
  const [savingVoiceConfig, setSavingVoiceConfig] = useState(false);
  const [alertingOrderId, setAlertingOrderId] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const autoAlertedAtRef = useRef<Record<string, number>>({});

  useEffect(() => {
    setDraft(shopSettings);
    setVoiceTextDraft(shopSettings.unpaidVoiceAlertText || '');
    const nextTables = Math.min(100, Math.max(1, Number(shopSettings.tableCount) || 10));
    setQrTableCount(nextTables);
  }, [shopSettings]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setPosClock(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      setNowMs(Date.now());
    }, 20000);
    return () => {
      window.clearInterval(timer);
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((tr) => tr.stop());
      }
      stopUnpaidVoiceAlert();
    };
  }, []);

  useEffect(() => {
    if (!shopSettings.unpaidAutoAlertEnabled) return;
    const thresholdMs = Math.max(1, Number(shopSettings.unpaidAlertMinutes) || 10) * 60 * 1000;
    const checkUnpaidWalkAway = () => {
      const now = Date.now();
      for (const ord of orders) {
        if (ord.paymentVerified) continue;
        if (!ord.createdAt || now - ord.createdAt < thresholdMs) continue;
        const lastAuto = autoAlertedAtRef.current[ord.id] || 0;
        if (now - lastAuto < 300_000) continue; // 5 min cooldown per order
        autoAlertedAtRef.current[ord.id] = now;
        const tbl = ord.customer?.tableNum;
        playUnpaidVoiceAlert({
          audioDataUri: shopSettings.unpaidVoiceAlertAudio,
          text: shopSettings.unpaidVoiceAlertText,
          lang,
          tableNum: tbl,
          amountUsd: ord.grandTotal,
          customerName: ord.customer?.name,
        });
        onToast(
          isEn
            ? `🔊 Unpaid reminder: ${ord.id}${tbl ? ` (Table ${tbl})` : ''} · $${Number(ord.grandTotal || 0).toFixed(2)}`
            : `🔊 ដាស់តឿនភ្ញៀវភ្លេចគិតលុយ៖ ${ord.id}${tbl ? ` (តុលេខ ${tbl})` : ''} · $${Number(ord.grandTotal || 0).toFixed(2)}`
        );
        break;
      }
    };
    const interval = window.setInterval(checkUnpaidWalkAway, 15000);
    return () => window.clearInterval(interval);
  }, [
    shopSettings.unpaidAutoAlertEnabled,
    shopSettings.unpaidAlertMinutes,
    shopSettings.unpaidVoiceAlertAudio,
    shopSettings.unpaidVoiceAlertText,
    orders,
    lang,
    isEn,
    onToast,
  ]);

  // Announce genuinely new incoming orders aloud with drink names & table number
  useEffect(() => {
    if (seenOrderIdsRef.current === null) {
      seenOrderIdsRef.current = new Set(orders.map((o) => o.id));
      return;
    }
    const seen = seenOrderIdsRef.current;
    const newlyArrived = orders.filter((o) => !seen.has(o.id));
    for (const o of orders) seen.add(o.id);
    if (newlyArrived.length === 0) return;

    if (voiceOrdersEnabled) {
      newlyArrived.slice(0, 3).forEach((ord) => {
        const spokenSummary = buildOrderAnnouncementText(ord, lang);
        onToast(`🔊 ${spokenSummary}`);
        announceNewOrderVoice({
          order: ord,
          lang,
          adminToken,
          playChime: true,
          customText: spokenSummary,
          voiceName: orderVoiceName,
          clarityMode: orderVoicePace,
        }).catch(() => {});
      });
    }
  }, [orders, voiceOrdersEnabled, orderVoiceName, orderVoicePace, lang, adminToken, onToast]);

  const handleSpeakOrder = async (ord: Order) => {
    if (speakingOrderId === ord.id) return;
    setSpeakingOrderId(ord.id);
    setSoundPrimed(true);
    try {
      const summary = buildOrderAnnouncementText(ord, lang);
      onToast(`🔊 ${summary}`);
      await announceNewOrderVoice({
        order: ord,
        lang,
        adminToken,
        playChime: true,
        customText: summary,
        voiceName: orderVoiceName,
        clarityMode: orderVoicePace,
      });
    } finally {
      setSpeakingOrderId(null);
    }
  };

  const handleSelectVoiceName = (nextVoice: OrderVoiceName) => {
    setOrderVoiceName(nextVoice);
    try {
      localStorage.setItem('cafe_admin_voice_name_v1', nextVoice);
    } catch {
      // ignore
    }
  };

  const handleSelectVoicePace = (nextPace: OrderVoicePace) => {
    setOrderVoicePace(nextPace);
    try {
      localStorage.setItem('cafe_admin_voice_pace_v1', nextPace);
    } catch {
      // ignore
    }
  };

  const handleTestOrderVoice = (voiceOverride?: OrderVoiceName, paceOverride?: OrderVoicePace) => {
    unlockAudio();
    setSoundPrimed(true);
    const v = voiceOverride || orderVoiceName;
    const p = paceOverride || orderVoicePace;
    const sampleOrder = {
      type: 'dinein' as const,
      items: [
        { name: isEn ? 'Iced Latte' : 'កាហ្វេទឹកដោះគោទឹកកក', qty: 2 },
        { name: isEn ? 'Matcha Cream' : 'ម៉ាត់ឆា គ្រីម', qty: 1 },
      ],
      customer: { tableNum: 5 },
    };
    const msg = buildOrderAnnouncementText(sampleOrder, lang);
    onToast(`🔊 ${msg}`);
    announceNewOrderVoice({
      order: sampleOrder,
      lang,
      adminToken,
      playChime: true,
      customText: msg,
      voiceName: v,
      clarityMode: p,
    }).catch(() => {});
  };

  const sampleDynamicKhqr = useMemo(
    () =>
      buildDynamicKhqr({
        basePayload: draft.khqrPayload,
        bakongId: draft.khqrBakongId,
        merchantName: draft.khqrMerchantName || draft.brandTitle,
        amountUsd: 1.5,
        currency: draft.khqrCurrency || 'USD',
        khrRate: draft.khqrKhrRate || 4100,
        billNumber: 'TEST01',
      }),
    [
      draft.khqrPayload,
      draft.khqrBakongId,
      draft.khqrMerchantName,
      draft.brandTitle,
      draft.khqrCurrency,
      draft.khqrKhrRate,
    ]
  );

  useEffect(() => {
    if (!sampleDynamicKhqr.isOfficialEmv) {
      setKhqrPreviewUrl((prev) => (prev === '' ? prev : ''));
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      QRCode.toDataURL(sampleDynamicKhqr.payload, {
        width: 140,
        margin: 1,
        errorCorrectionLevel: 'M',
      })
        .then((url) => {
          if (!cancelled) setKhqrPreviewUrl((prev) => (prev === url ? prev : url));
        })
        .catch(() => {
          if (!cancelled) setKhqrPreviewUrl((prev) => (prev === '' ? prev : ''));
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [sampleDynamicKhqr.isOfficialEmv, sampleDynamicKhqr.payload]);

  useEffect(() => {
    if (!adminToken) return;
    const ctrl = new AbortController();
    fetchWithTimeout(
      '/api/admin/config',
      {
        headers: { Authorization: `Bearer ${adminToken}` },
        signal: ctrl.signal,
      },
      10000
    )
      .then((r) => {
        if (r.status === 401) {
          onRequireReauth();
          return null;
        }
        return r.json();
      })
      .then((data) => {
        if (data?.ok) {
          if (data.secrets) setSecrets({ ...EMPTY_SECRETS, ...data.secrets });
          if (Array.isArray(data.members) && data.members.length > 0) setServerMembers(data.members);
        }
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [adminToken, onRequireReauth]);

  useEffect(() => {
    if (!adminToken || activeTab !== 'orders') return;
    let cancelled = false;
    const fetchPendingKhqr = async () => {
      try {
        const res = await fetchWithTimeout(
          '/api/payments/khqr/pending',
          { headers: { Authorization: `Bearer ${adminToken}` } },
          6000
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { ok?: boolean; sessions?: PendingKhqrSession[] };
        if (!data?.ok || !Array.isArray(data.sessions) || cancelled) return;

        const nextList = data.sessions;
        const seen = seenPendingPayIdsRef.current;
        if (seen.size > 0 && nextList.some((s) => !seen.has(s.id))) {
          playAdminAlertSound();
        }
        seenPendingPayIdsRef.current = new Set(nextList.map((s) => s.id));
        setPendingKhqrSessions(nextList);
      } catch {
        // ignore transient poll failure
      }
    };
    fetchPendingKhqr();
    const timer = setInterval(() => {
      if (document.visibilityState !== 'hidden') fetchPendingKhqr();
    }, 3000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [adminToken, activeTab]);

  const handleDecideKhqr = async (
    sessionId: string,
    decision: 'approve' | 'amount_mismatch' | 'reject'
  ) => {
    unlockAudio();
    if (!adminToken || decidingSessionId) return;
    setDecidingSessionId(sessionId);
    try {
      const res = await fetchWithTimeout(
        '/api/payments/khqr/admin-decide',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ sessionId, decision }),
        },
        8000
      );
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (res.status === 401) {
        onRequireReauth();
        return;
      }
      if (!data?.ok) {
        onToast(data?.error || (isEn ? 'Failed to update KHQR session' : 'មិនអាចបច្ចុប្បន្នភាព KHQR បានទេ'));
        return;
      }
      setPendingKhqrSessions((prev) => prev.filter((s) => s.id !== sessionId));
      onToast(
        decision === 'approve'
          ? isEn
            ? '✅ Approved KHQR payment — customer can now submit order!'
            : '✅ បានអនុម័តការទូទាត់ KHQR! អតិថិជនអាចចុចបញ្ជាក់ការកម្ម៉ង់បានហើយ'
          : decision === 'amount_mismatch'
            ? isEn
              ? '⚠️ Marked KHQR as amount mismatch'
              : '⚠️ បានជូនដំណឹងភ្ញៀវថា ចំនួនលុយមិនគ្រប់'
            : isEn
              ? '❌ Rejected KHQR payment'
              : '❌ បានបដិសេធ៖ មិនទាន់ឃើញទឹកប្រាក់ចូល'
      );
    } catch {
      onToast(isEn ? 'Could not reach server' : 'មិនអាចភ្ជាប់ទៅ Server បានទេ');
    } finally {
      setDecidingSessionId(null);
    }
  };

  const displayedMembers = serverMembers.length > 0 ? serverMembers : members;
  const activeOrderIds = useMemo(() => new Set(orders.map((o) => o.id)), [orders]);
  const archivedOrderEntries = useMemo(
    () =>
      financeEntries.filter(
        (e) =>
          e.entryKind === 'archived_order' &&
          e.type === 'income' &&
          (!e.sourceOrderId || !activeOrderIds.has(e.sourceOrderId))
      ),
    [financeEntries, activeOrderIds]
  );
  const todayLocalYmd = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);
  const archivedTodayEntries = useMemo(
    () => archivedOrderEntries.filter((e) => e.date === todayLocalYmd),
    [archivedOrderEntries, todayLocalYmd]
  );
  const archivedAllRevenue = archivedOrderEntries.reduce((s, e) => s + Number(e.amount || 0), 0);
  const archivedTodayRevenue = archivedTodayEntries.reduce((s, e) => s + Number(e.amount || 0), 0);
  const activeTotalRevenue = orders.reduce((s, o) => s + Number(o.grandTotal || 0), 0);
  const totalRevenue = activeTotalRevenue + archivedAllRevenue;
  const todayStartMs = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }, []);
  const todayOrders = orders.filter((o) => Number(o.createdAt || 0) >= todayStartMs);
  const todayRevenue =
    todayOrders.reduce((s, o) => s + Number(o.grandTotal || 0), 0) + archivedTodayRevenue;
  const completedOrdersCount = orders.filter((o) => o.status === 'Completed').length;
  const unpaidOrders = orders.filter((o) => !o.paymentVerified);
  const unpaidOrdersCount = unpaidOrders.length;
  const unpaidAmountUsd = unpaidOrders.reduce((s, o) => s + Number(o.grandTotal || 0), 0);
  const cashRevenue = orders
    .filter((o) => o.payment === 'Cash')
    .reduce((s, o) => s + Number(o.grandTotal || 0), 0);
  const khqrRevenue = orders
    .filter((o) => o.payment !== 'Cash')
    .reduce((s, o) => s + Number(o.grandTotal || 0), 0);
  const pendingCount = orders.filter((o) => o.status === 'Pending').length;
  const brewingCount = orders.filter((o) => o.status === 'Brewing').length;
  const readyCount = orders.filter((o) => o.status === 'Ready').length;
  const activeDeliveryCount = orders.filter((o) => o.type === 'delivery' && o.status !== 'Completed').length;
  const viewingReceiptOrder = useMemo(
    () => (viewingReceiptOrderId ? orders.find((o) => o.id === viewingReceiptOrderId) || null : null),
    [orders, viewingReceiptOrderId]
  );
  const filteredOrders = useMemo(() => {
    const statusFiltered =
      orderFilter === 'All'
        ? orders
        : orderFilter === 'Unpaid'
          ? unpaidOrders
          : orders.filter((o) => o.status === orderFilter);
    const base =
      orderTypeFilter === 'all'
        ? statusFiltered
        : statusFiltered.filter((o) => o.type === orderTypeFilter);
    const q = orderSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter((o) => {
      const cust = o.customer || { name: '', phone: '' };
      return (
        String(o.id || '').toLowerCase().includes(q) ||
        String(cust.name || '').toLowerCase().includes(q) ||
        String(cust.phone || '').toLowerCase().includes(q) ||
        String(cust.tableNum || '').toLowerCase().includes(q) ||
        String(cust.addressName || '').toLowerCase().includes(q) ||
        String(o.paymentRef || '').toLowerCase().includes(q) ||
        (o.items || []).some((it) => String(it.name || '').toLowerCase().includes(q))
      );
    });
  }, [orderFilter, orderTypeFilter, orders, unpaidOrders, orderSearch]);

  const launchChecks = [
    {
      id: 'storage',
      ok: Boolean(serverPersistent || getFirebaseBase(shopSettings.firebaseUrl)),
      label: isEn ? 'Cloud Database (KV or Firebase)' : 'Database រក្សាទិន្នន័យ (KV ឬ Firebase)',
      tab: 'settings' as AdminTab,
    },
    {
      id: 'khqr',
      ok: Boolean(shopSettings.khqrBakongId || shopSettings.khqrPayload || shopSettings.khqrImg),
      label: isEn ? 'KHQR Payment Setup' : 'ប្រព័ន្ធស្កេន KHQR ធនាគារ',
      tab: 'settings' as AdminTab,
    },
    {
      id: 'telegram',
      ok: Boolean(secrets.botToken && draft.botUsername),
      label: isEn ? 'Telegram Bot Connected' : 'Telegram Bot ផ្ញើសារកម្ម៉ង់',
      tab: 'settings' as AdminTab,
    },
    {
      id: 'menu',
      ok: menuItems.some((m) => m.available),
      label: isEn ? 'Available Menu Items' : 'មុខទំនិញក្នុងម៉ឺនុយ',
      tab: 'menu' as AdminTab,
    },
    {
      id: 'tables',
      ok: (Number(shopSettings.tableCount) || 0) >= 1,
      label: isEn ? `Table QR (${Number(shopSettings.tableCount) || 10} tables)` : `QR តុ (${Number(shopSettings.tableCount) || 10} តុ)`,
      tab: 'qr' as AdminTab,
    },
    {
      id: 'open',
      ok: shopSettings.isOpen !== false,
      label: isEn ? 'Shop Open for Orders' : 'បើកទទួលការកម្ម៉ង់ (Shop Open)',
      tab: 'orders' as AdminTab,
    },
  ];
  const launchReadyCount = launchChecks.filter((c) => c.ok).length;

  useEffect(() => {
    if (!confirmDeleteOrderId) return;
    const tmr = window.setTimeout(() => setConfirmDeleteOrderId(null), 6000);
    return () => window.clearTimeout(tmr);
  }, [confirmDeleteOrderId]);

  useEffect(() => {
    if (!confirmClearCompleted) return;
    const tmr = window.setTimeout(() => setConfirmClearCompleted(false), 4500);
    return () => window.clearTimeout(tmr);
  }, [confirmClearCompleted]);

  useEffect(() => {
    if (!confirmDeleteMenuId) return;
    const tmr = window.setTimeout(() => setConfirmDeleteMenuId(null), 3500);
    return () => window.clearTimeout(tmr);
  }, [confirmDeleteMenuId]);

  useEffect(() => {
    if (!confirmRestoreDefaults) return;
    const tmr = window.setTimeout(() => setConfirmRestoreDefaults(false), 4000);
    return () => window.clearTimeout(tmr);
  }, [confirmRestoreDefaults]);

  useEffect(() => {
    if (!lastDeletedMenuItem) return;
    const tmr = window.setTimeout(() => setLastDeletedMenuItem(null), 12000);
    return () => window.clearTimeout(tmr);
  }, [lastDeletedMenuItem]);

  const reportOrders = useMemo(() => {
    if (reportRange === 'all') return orders;
    const now = new Date();
    let cutoffMs = 0;
    if (reportRange === 'today') {
      const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      cutoffMs = startToday;
    } else if (reportRange === '7d') {
      cutoffMs = now.getTime() - 7 * 24 * 60 * 60 * 1000;
    } else if (reportRange === '30d') {
      cutoffMs = now.getTime() - 30 * 24 * 60 * 60 * 1000;
    }
    return orders.filter((o) => {
      if (o.createdAt) return o.createdAt >= cutoffMs;
      return reportRange !== 'today';
    });
  }, [orders, reportRange]);

  const archivedReportSummary = useMemo(() => {
    const now = new Date();
    let cutoffDate = '';
    if (reportRange === 'today') {
      cutoffDate = todayLocalYmd;
    } else if (reportRange === '7d') {
      const d = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
      cutoffDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    } else if (reportRange === '30d') {
      const d = new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000);
      cutoffDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    const matching = archivedOrderEntries.filter((e) => !cutoffDate || e.date >= cutoffDate);
    return {
      count: matching.length,
      revenue: matching.reduce((s, e) => s + Number(e.amount || 0), 0),
    };
  }, [archivedOrderEntries, reportRange, todayLocalYmd]);

  const salesReportSummary = useMemo(() => {
    let revenue = 0;
    let paidRevenue = 0;
    let cashTotal = 0;
    let khqrTotal = 0;
    let discountTotal = 0;
    let totalCups = 0;
    const itemMap = new Map<string, { name: string; qty: number; sales: number }>();

    for (const o of reportOrders) {
      const gt = Number(o.grandTotal || 0);
      revenue += gt;
      if (o.paymentVerified) paidRevenue += gt;
      if (o.payment === 'KHQR / ABA') khqrTotal += gt;
      else cashTotal += gt;
      discountTotal += Number(o.promoDisc || 0) + Number(o.loyaltyDisc || 0);

      for (const it of o.items || []) {
        const qty = Math.max(1, Number(it.qty) || 1);
        totalCups += qty;
        const name = String(it.name || 'Item').trim();
        const key = name.toLowerCase();
        const cur = itemMap.get(key) || { name, qty: 0, sales: 0 };
        cur.qty += qty;
        cur.sales += Number(it.unitPrice || 0) * qty;
        itemMap.set(key, cur);
      }
    }

    const topItems = Array.from(itemMap.values()).sort((a, b) => b.qty - a.qty || b.sales - a.sales);
    const totalCount = reportOrders.length;
    const avgTicket = totalCount > 0 ? revenue / totalCount : 0;
    return {
      count: totalCount,
      revenue: revenue + archivedReportSummary.revenue,
      activeRevenue: revenue,
      paidRevenue,
      cashTotal,
      khqrTotal,
      discountTotal,
      totalCups,
      avgTicket,
      topItems,
    };
  }, [reportOrders, archivedReportSummary]);

  const downloadCsvFile = (csvContent: string, suffix: string) => {
    const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const fileSlug =
      (shopSettings.brandTitle || 'shop')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'shop';
    a.download = `${fileSlug}-${suffix}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportOrdersCsv = (sourceOrders: Order[] = reportOrders) => {
    if (!sourceOrders.length) {
      onToast(isEn ? 'No orders in this range to export.' : 'មិនទាន់មានការកម្ម៉ង់ក្នុងរយៈពេលនេះសម្រាប់ទាញយកទេ!');
      return;
    }
    const esc = (v: unknown) => {
      const s = String(v ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };
    const header = [
      'Order ID',
      'Timestamp',
      'Type',
      'Table / Address',
      'Customer',
      'Phone',
      'Payment',
      'Paid',
      'Status',
      'Items',
      'Subtotal ($)',
      'Promo ($)',
      'Loyalty ($)',
      'Delivery ($)',
      'Grand Total ($)',
    ];
    let sumSubtotal = 0;
    let sumPromo = 0;
    let sumLoyalty = 0;
    let sumFee = 0;
    let sumGrand = 0;
    const rows = sourceOrders.map((o) => {
      const c = o.customer || { name: '', phone: '' };
      const loc = o.type === 'dinein' ? `Table ${c.tableNum || 1}` : c.addressName || 'Delivery';
      const itemsSummary = (o.items || []).map((i) => `${i.qty}x ${i.name} (${i.options})`).join(' | ');
      const sub = Number(o.subtotal || 0);
      const promo = Number(o.promoDisc || 0);
      const loy = Number(o.loyaltyDisc || 0);
      const fee = Number(o.fee || 0);
      const gt = Number(o.grandTotal || 0);
      sumSubtotal += sub;
      sumPromo += promo;
      sumLoyalty += loy;
      sumFee += fee;
      sumGrand += gt;
      return [
        esc(o.id),
        esc(o.createdAt ? new Date(o.createdAt).toLocaleString() : o.timestamp),
        esc(o.type),
        esc(loc),
        esc(c.name),
        esc(c.phone),
        esc(o.payment),
        esc(o.paymentVerified ? 'PAID' : 'UNPAID'),
        esc(o.status),
        esc(itemsSummary),
        sub.toFixed(2),
        promo.toFixed(2),
        loy.toFixed(2),
        fee.toFixed(2),
        gt.toFixed(2),
      ].join(',');
    });
    const summaryRow = [
      esc(`TOTAL (${sourceOrders.length} orders)`),
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      sumSubtotal.toFixed(2),
      sumPromo.toFixed(2),
      sumLoyalty.toFixed(2),
      sumFee.toFixed(2),
      sumGrand.toFixed(2),
    ].join(',');
    downloadCsvFile([header.map(esc).join(','), ...rows, '', summaryRow].join('\r\n'), `orders-${reportRange}`);
    onToast(isEn ? '✓ Exported Excel CSV report!' : '✓ បានទាញយករបាយការណ៍ Excel CSV ជោគជ័យ!');
  };

  const handleExportItemsCsv = () => {
    if (!salesReportSummary.topItems.length) {
      onToast(isEn ? 'No sold items in this range.' : 'មិនទាន់មានទិន្នន័យលក់ក្នុងរយៈពេលនេះទេ!');
      return;
    }
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['Rank', 'Menu Item', 'Quantity Sold', 'Gross Sales ($)'];
    const rows = salesReportSummary.topItems.map((it, idx) =>
      [idx + 1, esc(it.name), it.qty, it.sales.toFixed(2)].join(',')
    );
    downloadCsvFile([header.map(esc).join(','), ...rows].join('\r\n'), `top-items-${reportRange}`);
    onToast(isEn ? '✓ Exported Best Sellers CSV!' : '✓ បានទាញយករបាយការណ៍មុខទំនិញលក់ដាច់ CSV!');
  };

  const handleExportMembersCsv = () => {
    if (!displayedMembers.length) {
      onToast(isEn ? 'No members to export.' : 'មិនទាន់មានសមាជិកសម្រាប់ទាញយកទេ!');
      return;
    }
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['Member ID', 'Name', 'Phone', 'Phone Verified', 'Telegram', 'Points'];
    const rows = displayedMembers.map((m) =>
      [
        esc(m.id),
        esc(m.name),
        esc(m.phone || ''),
        esc(m.phoneVerified ? 'YES' : 'NO'),
        esc(m.telegramUsername || m.tg || (m.telegramId ? `#${m.telegramId}` : '')),
        Number(m.points || 0),
      ].join(',')
    );
    downloadCsvFile([header.map(esc).join(','), ...rows].join('\r\n'), 'members');
    onToast(isEn ? '✓ Exported Members CSV!' : '✓ បានទាញយកបញ្ជីសមាជិក CSV!');
  };

  const handleAdjustMemberPoints = async (memberId: string | number, delta: number) => {
    if (!adminToken || adjustingMemberId) return;
    setAdjustingMemberId(String(memberId));
    try {
      const res = await fetchWithTimeout(
        `/api/admin/members/${encodeURIComponent(String(memberId))}/points`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ delta }),
        },
        8000
      );
      if (res.status === 401) {
        onRequireReauth();
        return;
      }
      const data = (await res.json()) as { ok?: boolean; member?: Member; error?: string };
      if (!res.ok || !data.ok || !data.member) {
        onToast(data.error || (isEn ? 'Could not update points' : 'មិនអាចកែពិន្ទុបានទេ'));
        return;
      }
      setServerMembers((prev) =>
        prev.map((m) => (String(m.id) === String(memberId) ? { ...m, points: data.member!.points } : m))
      );
      onToast(
        isEn
          ? `Updated points: ${data.member.points} ★`
          : `បានកែពិន្ទុសមាជិក៖ ${data.member.points} ★`
      );
    } catch {
      onToast(isEn ? 'Could not reach server' : 'មិនអាចភ្ជាប់ទៅ Server បានទេ');
    } finally {
      setAdjustingMemberId(null);
    }
  };

  const activeCategoryPresets: CategoryPreset[] =
    Array.isArray(shopSettings.categoryPresets) ? shopSettings.categoryPresets : CATEGORY_PRESETS;

  const persistShopSettingPatch = async (patch: Partial<ShopSettings>) => {
    const next: ShopSettings = { ...shopSettings, ...patch };
    setDraft(next);
    return onUpdateShopSettings(next);
  };

  const handleAddCategoryPreset = async () => {
    const km = newCatKm.trim();
    const en = newCatEn.trim();
    if (!km && !en) {
      onToast(isEn ? 'Enter a category name first' : 'សូមវាយឈ្មោះប្រភេទមុខទំនិញជាមុនសិន');
      return;
    }
    const val = en || km;
    const valEn = en || km;
    const labelKm = km && en && km.toLowerCase() !== en.toLowerCase() ? `${km} (${en})` : km || en;
    const labelEn = en || km;
    if (activeCategoryPresets.some((p) => p.value.trim().toLowerCase() === val.toLowerCase())) {
      onToast(isEn ? 'This category already exists' : 'ប្រភេទមុខទំនិញនេះមានរួចហើយ');
      return;
    }
    const next = [...activeCategoryPresets, { value: val, valueEn: valEn, labelKm, labelEn }];
    setSavingCategoryPresets(true);
    try {
      await persistShopSettingPatch({ categoryPresets: next });
      setItemCat(val);
      setItemCatEn(valEn);
      setNewCatKm('');
      setNewCatEn('');
      onToast(isEn ? `✓ Added category "${labelEn}"` : `✓ បានបន្ថែមប្រភេទ "${labelKm}"`);
    } finally {
      setSavingCategoryPresets(false);
    }
  };

  const handleRemoveCategoryPreset = async (valueToRemove: string) => {
    const next = activeCategoryPresets.filter(
      (p) => p.value.trim().toLowerCase() !== valueToRemove.trim().toLowerCase()
    );
    setSavingCategoryPresets(true);
    try {
      await persistShopSettingPatch({ categoryPresets: next });
      onToast(isEn ? '✓ Removed category' : '✓ បានដកប្រភេទមុខទំនិញចេញហើយ');
    } finally {
      setSavingCategoryPresets(false);
    }
  };

  const handleResetCategoryPresets = async () => {
    setSavingCategoryPresets(true);
    try {
      await persistShopSettingPatch({ categoryPresets: DEFAULT_CATEGORY_PRESETS });
      onToast(isEn ? '✓ Restored default categories' : '✓ បានស្តារប្រភេទមុខទំនិញដើមឡើងវិញ');
    } finally {
      setSavingCategoryPresets(false);
    }
  };

  const handleStopVoiceRecording = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    setIsRecordingVoice(false);
  };

  const handleStartVoiceRecording = async () => {
    unlockAudio();
    if (isRecordingVoice) {
      handleStopVoiceRecording();
      return;
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      onToast(
        isEn
          ? 'Microphone recording is not supported on this browser — use custom voice text instead.'
          : 'កម្មវិធីនេះមិនគាំទ្រការថតសំលេងទេ — អាចប្រើអត្ថបទអានសំលេងខាងក្រោមបាន!'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      recordChunksRef.current = [];
      const preferredMime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(
        (m) => {
          try {
            return MediaRecorder.isTypeSupported(m);
          } catch {
            return false;
          }
        }
      );
      const recorder = new MediaRecorder(
        stream,
        preferredMime
          ? { mimeType: preferredMime, audioBitsPerSecond: 16000 }
          : { audioBitsPerSecond: 16000 }
      );
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        mediaStreamRef.current = null;
        if (recordTimerRef.current) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        setIsRecordingVoice(false);
        const blob = new Blob(recordChunksRef.current, {
          type: recorder.mimeType || preferredMime || 'audio/webm',
        });
        if (blob.size < 400) {
          onToast(isEn ? 'Recording too short' : 'ការថតសំលេងខ្លីពេក សូមព្យាយាមម្តងទៀត');
          return;
        }
        if (blob.size > 320_000) {
          onToast(
            isEn
              ? 'Voice clip too large (>320KB) — keep under 12s.'
              : 'ឯកសារសំលេងធំពេក — សូមថតខ្លីជាង 12 វិនាទី'
          );
          return;
        }
        const reader = new FileReader();
        reader.onload = async () => {
          const dataUri = typeof reader.result === 'string' ? reader.result : '';
          if (!dataUri.startsWith('data:audio/')) return;
          setSavingVoiceConfig(true);
          try {
            await persistShopSettingPatch({ unpaidVoiceAlertAudio: dataUri });
            onToast(isEn ? '✓ Saved custom shop voice recording!' : '✓ បានរក្សាទុកសារសំលេងថតផ្ទាល់រួចរាល់!');
          } finally {
            setSavingVoiceConfig(false);
          }
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();
      setIsRecordingVoice(true);
      setRecordingSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          const next = prev + 1;
          if (next >= 12) {
            handleStopVoiceRecording();
          }
          return next;
        });
      }, 1000);
    } catch {
      setIsRecordingVoice(false);
      onToast(
        isEn
          ? 'Could not access microphone — check browser permission.'
          : 'មិនអាចបើកមីក្រូហ្វូនបានទេ — សូមអនុញ្ញាត Microphone ជាមុនសិន'
      );
    }
  };

  const handleSaveVoiceAlertConfig = async () => {
    setSavingVoiceConfig(true);
    try {
      await persistShopSettingPatch({ unpaidVoiceAlertText: voiceTextDraft.trim() });
      onToast(isEn ? '✓ Saved voice alert message!' : '✓ បានរក្សាទុកសារសំលេងដាស់តឿនរួចរាល់!');
    } finally {
      setSavingVoiceConfig(false);
    }
  };

  const feedbackEntries = useMemo(() => {
    const orderEntries = orders
      .filter((o) => Boolean(o.feedback && o.feedback.rating >= 1))
      .map((o) => ({
        key: `ord-${o.id}`,
        source: 'order' as const,
        reviewId: undefined as string | undefined,
        orderId: o.id,
        customerName: o.feedback!.customerName || o.customer?.name || (isEn ? 'Customer' : 'ភ្ញៀវ'),
        rating: Number(o.feedback!.rating || 0),
        comment: o.feedback!.comment || '',
        tags: [] as string[],
        submittedAt: Number(o.feedback!.submittedAt || o.createdAt || 0),
        dateLabel: o.feedback!.submittedAt
          ? new Date(o.feedback!.submittedAt).toLocaleString(isEn ? 'en-US' : 'km-KH', {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : o.timestamp,
        itemsSummary: o.items.map((it) => `${it.qty}x ${it.name}`).join(', '),
      }));
    const storeEntries = shopReviews
      .filter((r) => Boolean(r && r.rating >= 1))
      .map((r) => ({
        key: `rev-${r.id}`,
        source: 'storefront' as const,
        reviewId: r.id,
        orderId: r.orderId,
        customerName: r.customerName || (isEn ? 'Guest' : 'ភ្ញៀវហាង'),
        rating: Number(r.rating || 0),
        comment: r.comment || '',
        tags: Array.isArray(r.tags) ? r.tags : [],
        submittedAt: Number(r.submittedAt || 0),
        dateLabel: r.submittedAt
          ? new Date(r.submittedAt).toLocaleString(isEn ? 'en-US' : 'km-KH', {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : '',
        itemsSummary: '',
      }));
    return [...storeEntries, ...orderEntries].sort((a, b) => b.submittedAt - a.submittedAt);
  }, [orders, shopReviews, isEn]);

  const averageRating = useMemo(() => {
    if (!feedbackEntries.length) return 0;
    const sum = feedbackEntries.reduce((s, r) => s + r.rating, 0);
    return sum / feedbackEntries.length;
  }, [feedbackEntries]);

  const existingCategories = useMemo(
    () => Array.from(new Set(menuItems.map((m) => m.category).filter(Boolean))),
    [menuItems]
  );

  const filteredMenuItems = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (menuTypeFilter !== 'all' && item.type !== menuTypeFilter) return false;
      if (menuCatFilter !== 'All' && item.category !== menuCatFilter) return false;
      if (!q) return true;
      return (
        (item.name || '').toLowerCase().includes(q) ||
        (item.nameEn || '').toLowerCase().includes(q) ||
        (item.category || '').toLowerCase().includes(q) ||
        (item.categoryEn || '').toLowerCase().includes(q)
      );
    });
  }, [menuItems, menuSearch, menuTypeFilter, menuCatFilter]);

  const existingMenuNameSet = useMemo(() => {
    const set = new Set<string>();
    for (const m of menuItems) {
      if (m.name) set.add(m.name.trim().toLowerCase());
      if (m.nameEn) set.add(m.nameEn.trim().toLowerCase());
    }
    return set;
  }, [menuItems]);

  const generateQRs = async (explicitCount?: number) => {
    if (generatingQRs) return;
    const count = Math.min(100, Math.max(1, Number(explicitCount ?? qrTableCount) || 10));
    const base =
      qrBaseUrl.trim().split('?')[0].split('#')[0] ||
      (typeof window !== 'undefined' ? window.location.origin : '');
    setGeneratingQRs(true);
    try {
      const next: Record<number, string> = {};
      for (let i = 1; i <= count; i++) {
        try {
          next[i] = await QRCode.toDataURL(`${base}?table=${i}`, {
            width: 160,
            margin: 1,
            color: { dark: '#0D4A3E', light: '#FFFFFF' },
          });
        } catch {
          // ignore
        }
      }
      setQrDataUrls(next);
    } finally {
      setGeneratingQRs(false);
    }
  };

  const handleApplyTableCount = async (rawNextCount: number) => {
    const nextCount = Math.min(100, Math.max(1, Math.round(rawNextCount) || 1));
    setQrTableCount(nextCount);
    setDraft((prev) => ({ ...prev, tableCount: nextCount }));
    await onUpdateShopSettings({ ...shopSettings, tableCount: nextCount });
    await generateQRs(nextCount);
    onToast(
      isEn
        ? `✓ Updated shop to ${nextCount} tables`
        : `✓ បានកំណត់ចំនួនតុសរុប ${nextCount} រួចរាល់!`
    );
  };

  useEffect(() => {
    if (activeTab === 'qr') generateQRs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  const downloadSticker = (tableNum: number) => {
    const dataUrl = qrDataUrls[tableNum];
    if (!dataUrl) return;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 400;
      c.height = 520;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, 400, 520);
      ctx.fillStyle = '#0D4A3E';
      ctx.fillRect(0, 0, 400, 110);
      ctx.strokeStyle = '#0D4A3E';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, 392, 512);
      ctx.fillStyle = '#FCD34D';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(shopSettings.brandTitle, 200, 40);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText(`TABLE ${tableNum} · តុលេខ ${tableNum}`, 200, 82);
      ctx.drawImage(img, 85, 145, 230, 230);
      ctx.fillStyle = '#0D4A3E';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('SCAN TO ORDER · ស្កេនដើម្បីកម្ម៉ង់', 200, 425);
      ctx.fillStyle = '#6B7280';
      ctx.font = '14px sans-serif';
      ctx.fillText(qrWifiText, 200, 460);
      const a = document.createElement('a');
      a.download = `QR-Table-${tableNum}.png`;
      a.href = c.toDataURL('image/png');
      a.click();
    };
    img.src = dataUrl;
  };

  const resetMenuForm = () => {
    setEditId('');
    setItemType('drink');
    setItemName('');
    setItemNameEn('');
    setItemPrice('');
    setItemDiscount('0');
    setItemStockQty('');
    setItemCat('');
    setItemCatEn('');
    setItemImg('');
    setItemDesc('');
    setItemDescEn('');
    setItemAvailable(true);
    setItemFeatured(false);
  };

  const notifyMenuSyncResult = (res: SyncResult | void, okMessage: string) => {
    if (res && res.reauth) return;
    if (res && !res.ok) return;
    if (res && !res.persistent) {
      onToast(
        isEn
          ? 'Saved locally! Connect CAFE_KV or Firebase so customers see updates.'
          : 'បានរក្សាទុក! ប៉ុន្តែត្រូវភ្ជាប់ CAFE_KV ឬ Firebase ទើបអ្នកផ្សេងឃើញ'
      );
    } else {
      onToast(okMessage);
    }
  };

  const handleSaveMenuItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanKm = itemName.trim();
    const cleanEn = itemNameEn.trim();
    if (!cleanKm && !cleanEn) {
      onToast(isEn ? 'Please enter an item name' : 'សូមបញ្ចូលឈ្មោះទំនិញ');
      return;
    }

    const price = parseFloat(itemPrice) || 0;
    const discount = Math.min(90, Math.max(0, parseInt(itemDiscount, 10) || 0));
    const parsedStock = itemStockQty.trim() !== '' ? Math.max(0, Math.round(Number(itemStockQty) || 0)) : undefined;
    const category = itemCat.trim() || itemCatEn.trim() || 'Coffee';
    const categoryEn = itemCatEn.trim() || category;

    let nextMenu: MenuItem[];
    if (editId) {
      nextMenu = menuItems.map((m) => {
        if (String(m.id) !== editId) return m;
        const updated: MenuItem = {
          ...m,
          type: itemType,
          name: cleanKm || cleanEn,
          nameEn: cleanEn || cleanKm,
          price,
          discount,
          category,
          categoryEn,
          desc: itemDesc.trim(),
          descEn: itemDescEn.trim(),
          img: itemImg || m.img,
          available: itemAvailable,
          featured: itemFeatured,
        };
        if (parsedStock !== undefined) updated.stockQty = parsedStock;
        else delete updated.stockQty;
        return updated;
      });
    } else {
      const newItem: MenuItem = {
        id: Date.now(),
        type: itemType,
        name: cleanKm || cleanEn,
        nameEn: cleanEn || cleanKm,
        price,
        discount,
        category,
        categoryEn,
        img: itemImg || CAFE_ASSETS.icedLatte,
        desc: itemDesc.trim(),
        descEn: itemDescEn.trim(),
        available: itemAvailable,
        featured: itemFeatured,
        ...(parsedStock !== undefined ? { stockQty: parsedStock } : {}),
      };
      nextMenu = [newItem, ...menuItems];
    }
    resetMenuForm();
    const res = await onUpdateMenu(nextMenu);
    notifyMenuSyncResult(
      res,
      isEn ? '✓ Menu item saved & synced across devices!' : '✓ បានរក្សាទុកទំនិញ និងចែករំលែកគ្រប់ឧបករណ៍!'
    );
  };

  const startEditItem = (item: MenuItem) => {
    setEditId(String(item.id));
    setItemType(item.type || 'drink');
    setItemName(item.name || '');
    setItemNameEn(item.nameEn || '');
    setItemPrice(String(item.price));
    setItemDiscount(String(item.discount || 0));
    setItemStockQty(typeof item.stockQty === 'number' ? String(item.stockQty) : '');
    setItemCat(item.category || '');
    setItemCatEn(item.categoryEn || item.category || '');
    setItemImg(item.img || '');
    setItemDesc(item.desc || '');
    setItemDescEn(item.descEn || '');
    setItemAvailable(item.available !== false);
    setItemFeatured(Boolean(item.featured));
    window.setTimeout(() => {
      menuFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleDuplicateItem = async (item: MenuItem) => {
    const copy: MenuItem = {
      ...item,
      id: Date.now() + Math.floor(Math.random() * 1000),
      name: `${item.name} (${isEn ? 'Copy' : 'ចម្លង'})`,
      nameEn: item.nameEn ? `${item.nameEn} (Copy)` : undefined,
    };
    const res = await onUpdateMenu([copy, ...menuItems]);
    notifyMenuSyncResult(res, isEn ? '✓ Duplicated menu item!' : '✓ បានចម្លងទំនិញថ្មី!');
  };

  const handleDeleteMenuItem = async (item: MenuItem) => {
    const idx = menuItems.findIndex((x) => x.id === item.id);
    const next = menuItems.filter((x) => x.id !== item.id);
    setConfirmDeleteMenuId(null);
    setLastDeletedMenuItem({ item, index: idx >= 0 ? idx : 0 });
    if (editId === String(item.id)) resetMenuForm();
    const res = await onUpdateMenu(next);
    notifyMenuSyncResult(
      res,
      isEn ? `✓ Removed "${getMenuName(item, lang)}"` : `✓ បានដក «${getMenuName(item, lang)}» ចេញពីម៉ឺនុយ!`
    );
  };

  const handleUndoDeleteMenuItem = async () => {
    if (!lastDeletedMenuItem) return;
    const { item, index } = lastDeletedMenuItem;
    setLastDeletedMenuItem(null);
    if (menuItems.some((m) => m.id === item.id)) return;
    const next = [...menuItems];
    next.splice(Math.min(index, next.length), 0, item);
    const res = await onUpdateMenu(next);
    notifyMenuSyncResult(
      res,
      isEn ? `↩️ Restored "${getMenuName(item, lang)}"` : `↩️ បានត្រឡប់ «${getMenuName(item, lang)}» ចូលម៉ឺនុយវិញ!`
    );
  };

  const handleRestoreDefaultMenu = async () => {
    const existingIds = new Set(menuItems.map((m) => String(m.id)));
    const existingNames = new Set(
      menuItems.flatMap((m) => [m.name, m.nameEn].filter(Boolean).map((n) => String(n).trim().toLowerCase()))
    );
    const missingDefaults = DEFAULT_MENU.filter(
      (d) =>
        !existingIds.has(String(d.id)) &&
        !existingNames.has(d.name.trim().toLowerCase()) &&
        (!d.nameEn || !existingNames.has(d.nameEn.trim().toLowerCase()))
    );
    setConfirmRestoreDefaults(false);
    if (!missingDefaults.length) {
      onToast(isEn ? 'All default menu items are already present!' : 'មុខទំនិញដើមទាំងអស់មាននៅក្នុងម៉ឺនុយរួចហើយ!');
      return;
    }
    const next = [...menuItems, ...missingDefaults];
    const res = await onUpdateMenu(next);
    notifyMenuSyncResult(
      res,
      isEn
        ? `✓ Restored ${missingDefaults.length} default items!`
        : `✓ បានស្តារម៉ឺនុយដើមចំនួន ${missingDefaults.length} មុខចូលវិញ!`
    );
  };

  const handleAddSelectedPresets = async () => {
    if (!selectedPresetIds.length) return;
    const picked = MENU_PRESET_TEMPLATES.filter((p) => selectedPresetIds.includes(p.presetId));
    if (!picked.length) return;
    const baseTime = Date.now();
    const additions: MenuItem[] = picked.map((p, idx) => ({
      id: baseTime + idx,
      type: p.type,
      name: p.name,
      nameEn: p.nameEn,
      price: p.price,
      discount: p.discount,
      category: p.category,
      categoryEn: p.categoryEn,
      img: p.img,
      desc: p.desc,
      descEn: p.descEn,
      available: true,
      featured: false,
    }));
    const nextMenu = [...additions, ...menuItems];
    setSelectedPresetIds([]);
    setShowPresetPicker(false);
    const res = await onUpdateMenu(nextMenu);
    notifyMenuSyncResult(
      res,
      isEn
        ? `✓ Added ${additions.length} items to menu!`
        : `✓ បានបន្ថែមម៉ឺនុយចំនួន ${additions.length} មុខ!`
    );
  };

  const toggleMenuSelection = (id: string | number) => {
    const key = String(id);
    setSelectedMenuIds((prev) => (prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]));
  };

  const handleBulkMenuAction = async (action: 'available' | 'soldout' | 'featured' | 'delete') => {
    if (!selectedMenuIds.length) return;
    const idSet = new Set(selectedMenuIds);
    let nextMenu: MenuItem[];
    if (action === 'available') {
      nextMenu = menuItems.map((m) => (idSet.has(String(m.id)) ? { ...m, available: true } : m));
    } else if (action === 'soldout') {
      nextMenu = menuItems.map((m) => (idSet.has(String(m.id)) ? { ...m, available: false } : m));
    } else if (action === 'featured') {
      nextMenu = menuItems.map((m) => (idSet.has(String(m.id)) ? { ...m, featured: !m.featured } : m));
    } else {
      nextMenu = menuItems.filter((m) => !idSet.has(String(m.id)));
    }
    const count = selectedMenuIds.length;
    setSelectedMenuIds([]);
    const res = await onUpdateMenu(nextMenu);
    notifyMenuSyncResult(
      res,
      isEn ? `✓ Updated ${count} selected items!` : `✓ បានកែប្រែទំនិញ ${count} មុខជោគជ័យ!`
    );
  };

  const handleAddTopping = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTopName.trim() && !newTopNameEn.trim()) return;
    const res = await onUpdateToppings([
      ...toppings,
      {
        id: Date.now(),
        name: newTopName.trim() || newTopNameEn.trim(),
        nameEn: newTopNameEn.trim() || newTopName.trim(),
        price: parseFloat(newTopPrice) || 0,
        available: true,
      },
    ]);
    setNewTopName('');
    setNewTopNameEn('');
    setNewTopPrice('');
    notifyMenuSyncResult(res, isEn ? '✓ Added topping!' : '✓ បានបន្ថែម Topping ថ្មី!');
  };

  const handleSaveEditTopping = async (tId: string | number) => {
    const cleanKm = editTopName.trim();
    const cleanEn = editTopNameEn.trim();
    if (!cleanKm && !cleanEn) {
      onToast(isEn ? 'Enter a topping name' : 'សូមបញ្ចូលឈ្មោះ Topping');
      return;
    }
    const nextPrice = Math.max(0, parseFloat(editTopPrice) || 0);
    const next = toppings.map((x) =>
      String(x.id) === String(tId)
        ? {
            ...x,
            name: cleanKm || cleanEn,
            nameEn: cleanEn || cleanKm,
            price: nextPrice,
          }
        : x
    );
    setEditingToppingId(null);
    const res = await onUpdateToppings(next);
    notifyMenuSyncResult(res, isEn ? '✓ Updated topping!' : '✓ បានកែប្រែ Topping រួចរាល់!');
  };

  const handleSaveDriverAssignment = (o: Order) => {
    const draftDriver = driverDrafts[o.id];
    const nextName = (draftDriver?.name ?? o.driverInfo?.name ?? '').trim();
    const nextPhone = (draftDriver?.phone ?? o.driverInfo?.phone ?? '').trim();
    onUpdateOrderDriverInfo(o.id, {
      ...o.driverInfo,
      name: nextName,
      phone: nextPhone,
    });
    onToast(
      isEn
        ? `✓ Updated driver info for ${o.id}`
        : `✓ បានរក្សាទុកព័ត៌មានអ្នកដឹកសម្រាប់ ${o.id}`
    );
  };

  const handleTestTelegram = async () => {
    if (!adminToken || testingTelegram) return;
    setTestingTelegram(true);
    setTgTestResult(null);
    try {
      const res = await fetchWithTimeout(
        '/api/admin/telegram/test',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            botToken: secrets.botToken,
            telegramGatewayToken: secrets.telegramGatewayToken,
          }),
        },
        10000
      );
      if (res.status === 401) {
        onRequireReauth();
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        botValid?: boolean;
        botUsername?: string;
        detectedChatId?: string;
        detectedChatTitle?: string;
        gatewayConfigured?: boolean;
      };
      if (!res.ok || !data?.ok) {
        const errMsg = data?.error || (isEn ? 'Telegram connection failed.' : 'ការភ្ជាប់ Telegram បរាជ័យ');
        setTgTestResult({ ok: false, message: errMsg });
        onToast(errMsg);
        return;
      }

      if (data.botUsername) {
        setDraft((prev) => ({ ...prev, botUsername: data.botUsername || prev.botUsername }));
      }
      if (data.detectedChatId && !secrets.chatId) {
        setSecrets((prev) => ({ ...prev, chatId: prev.chatId || data.detectedChatId || '' }));
      }
      const okParts = [
        data.botUsername
          ? isEn
            ? `Bot @${data.botUsername} connected`
            : `បានភ្ជាប់ Bot @${data.botUsername} ជោគជ័យ`
          : '',
        data.detectedChatId && !secrets.chatId
          ? isEn
            ? `auto-filled Chat ID (${data.detectedChatId})`
            : `ទាញយក Chat ID (${data.detectedChatId}) អូតូ`
          : '',
        data.gatewayConfigured
          ? isEn
            ? 'Telegram Gateway OTP ready'
            : 'Telegram Gateway OTP រួចរាល់'
          : '',
      ].filter(Boolean);

      const finalMsg =
        okParts.join(' · ') +
        (isEn ? ' — click Save Settings below!' : ' — កុំភ្លេចចុច «រក្សាទុក» ខាងក្រោម!');
      setTgTestResult({ ok: true, message: finalMsg });
      onToast(`✅ ${finalMsg}`);
    } catch {
      const netErr = isEn ? 'Could not reach server to test Telegram.' : 'មិនអាចភ្ជាប់ទៅ Server ដើម្បីតេស្ត Telegram បានទេ';
      setTgTestResult({ ok: false, message: netErr });
      onToast(netErr);
    } finally {
      setTestingTelegram(false);
    }
  };

  const handleTestBakong = async () => {
    if (!adminToken || testingBakong) return;
    const cleanToken = (secrets.bakongToken || '').replace(/\s+/g, '');
    if (!cleanToken) {
      const msg = isEn ? 'Please paste your Bakong Open API Token first.' : 'សូមបិទភ្ជាប់ Bakong Open API Token ជាមុនសិន!';
      setBakongTestResult({ ok: false, message: msg });
      onToast(msg);
      return;
    }
    setTestingBakong(true);
    setBakongTestResult(null);
    try {
      const res = await fetchWithTimeout(
        '/api/admin/bakong/test',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            bakongToken: cleanToken,
            bakongProxyUrl: (secrets.bakongProxyUrl || '').trim(),
          }),
        },
        10000
      );
      if (res.status === 401) {
        onRequireReauth();
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        apiConnected?: boolean;
        geoBlocked?: boolean;
        error?: string;
        expiresAt?: string;
        responseMessage?: string;
      };
      if (!res.ok || !data?.ok) {
        const errMsg = data?.error || (isEn ? 'Bakong API verification failed.' : 'ការភ្ជាប់ Bakong API បរាជ័យ');
        setBakongTestResult({ ok: false, message: errMsg });
        onToast(errMsg);
        return;
      }
      const expNote = data.expiresAt
        ? ` (${isEn ? 'Expires' : 'ផុតកំណត់'}: ${data.expiresAt.replace(' GMT', ' UTC')})`
        : '';
      if (data.geoBlocked) {
        const geoMsg = isEn
          ? `✓ Token is VALID${expNote} — however this Server IP is outside Cambodia and blocked by Bakong CloudFront (403 Geo-Block). Deploy from a Cambodia IP / Cloudflare PoP or enter a Cambodia Bakong Relay URL below; Auto Slip OCR & Telegram verification continue working normally.`
          : `✓ Token របស់អ្នកត្រឹមត្រូវ${expNote} — ប៉ុន្តែ IP Server នេះនៅក្រៅប្រទេសកម្ពុជា (ត្រូវ CloudFront របស់ Bakong បិទ 403 Geo-Block)។ ប្រើ Server/Cloudflare PoP នៅកម្ពុជា ឬដាក់ Bakong Relay URL ខាងក្រោម (បច្ចុប្បន្នអាចប្រើស្កេនវិក្កយបត្រ Auto OCR & Telegram បានធម្មតា)។`;
        setBakongTestResult({ ok: true, geoBlocked: true, message: geoMsg });
        onToast(
          isEn
            ? `✓ Bakong JWT Token valid${expNote} (Server IP geo-blocked by NBC)`
            : `✓ Token ត្រឹមត្រូវ${expNote} (IP ក្រៅកម្ពុជាត្រូវ CloudFront បិទ)`
        );
        return;
      }
      const okMsg = isEn
        ? `✅ Bakong Open API connected & active${expNote} — click Save Settings below!`
        : `✅ ភ្ជាប់ Bakong Open API ជោគជ័យ${expNote} — កុំភ្លេចចុច «រក្សាទុក» ខាងក្រោម!`;
      setBakongTestResult({ ok: true, geoBlocked: false, message: okMsg });
      onToast(okMsg);
    } catch {
      const netErr = isEn ? 'Could not reach server to test Bakong API.' : 'មិនអាចភ្ជាប់ទៅ Server ដើម្បីតេស្ត Bakong API បានទេ';
      setBakongTestResult({ ok: false, message: netErr });
      onToast(netErr);
    } finally {
      setTestingBakong(false);
    }
  };

  const handleSaveAllSettings = async () => {
    if (savingSettings) return;
    setSavingSettings(true);
    try {
      if (adminToken) {
        const res = await fetchWithTimeout(
          '/api/admin/config',
          {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({ secrets }),
          },
          12000
        );
        if (res.status === 401) {
          onRequireReauth();
          return;
        }
      }
      const shopRes = await onUpdateShopSettings(draft);
      if (shopRes && shopRes.reauth) return;
      if (shopRes && !shopRes.ok) return;
      if (shopRes && !shopRes.persistent) {
        onToast(
          isEn
            ? 'Saved locally! Connect CAFE_KV or Firebase for shared image/menu storage.'
            : 'បានរក្សាទុក! (ត្រូវភ្ជាប់ CAFE_KV ឬ Firebase ទើបអ្នកផ្សេងឃើញរូបថ្មី)'
        );
      } else {
        onToast(
          isEn
            ? '✓ Shop settings & images saved successfully!'
            : '✓ បានរក្សាទុកការកំណត់ហាង និងរូបភាពជោគជ័យ!'
        );
      }
    } catch {
      onToast(isEn ? 'Error saving settings' : 'មានបញ្ហាក្នុងការរក្សាទុកការកំណត់');
    } finally {
      setSavingSettings(false);
    }
  };

  const openOrderReceiptModal = (o: Order) => {
    setReceiptPngFallback('');
    setViewingReceiptOrderId(o.id);
  };

  const printOrderReceipt = async (o: Order) => {
    const res = await printReceiptDocument(o, shopSettings, lang);
    if (!res.printed && res.fallbackDataUrl) {
      setReceiptPngFallback(res.fallbackDataUrl);
      setViewingReceiptOrderId(o.id);
      onToast(
        isEn
          ? 'Direct print blocked — save or share the receipt image below!'
          : 'កម្មវិធីនេះបិទ Print ផ្ទាល់ — សូមរក្សាទុក ឬ Print រូបវិក្កយបត្រខាងក្រោម!'
      );
    }
  };

  const handleSaveAdminReceiptPng = async (o: Order) => {
    if (savingReceiptPng) return;
    setSavingReceiptPng(true);
    try {
      const saved = await saveOrShareReceiptPng(o, shopSettings, lang);
      if (saved.method === 'download') {
        onToast(isEn ? '✓ Receipt PNG downloaded!' : '✓ បានទាញយករូបវិក្កយបត្រជោគជ័យ!');
      } else if (saved.method === 'preview' && saved.dataUrl) {
        setReceiptPngFallback(saved.dataUrl);
        onToast(
          isEn
            ? 'Long-press the receipt image to Save or Print!'
            : 'ចុចឱ្យជាប់លើរូបវិក្កយបត្រ ដើម្បី Save ឬ Print!'
        );
      }
    } finally {
      setSavingReceiptPng(false);
    }
  };

  const handleResendOrderToTelegram = async (orderId: string) => {
    if (!onSendOrderToTelegram || sendingTgOrderId) return;
    setSendingTgOrderId(orderId);
    try {
      await onSendOrderToTelegram(orderId);
    } finally {
      setSendingTgOrderId(null);
    }
  };

  const deliveryPreview = (() => {
    if (draft.deliveryMode === 'free') {
      return isEn ? 'Preview: Free delivery $0.00!' : 'គំរូ៖ ដឹកជញ្ជូនហ្វ្រី $0.00!';
    }
    if (draft.deliveryMode === 'flat') {
      return isEn
        ? `Preview: Flat fee $${Number(draft.baseFee || 0).toFixed(2)}${
            draft.freeDeliveryOver > 0 ? ` (Free over $${draft.freeDeliveryOver})` : ''
          }`
        : `គំរូ៖ ថ្លៃដឹកថេរ $${Number(draft.baseFee || 0).toFixed(2)}${
            draft.freeDeliveryOver > 0 ? ` (ហ្វ្រីពេលទិញលើស $${draft.freeDeliveryOver})` : ''
          }`;
    }
    const ex = Math.round(((Number(draft.baseFee) || 0) + 2 * (Number(draft.deliveryRatePerKm) || 0)) * 4) / 4;
    return isEn
      ? `Preview: 2 km delivery = $${ex.toFixed(2)}${
          draft.freeDeliveryOver > 0 ? ` | Over $${draft.freeDeliveryOver} = Free` : ''
        }`
      : `គំរូ៖ ដឹក 2 km = $${ex.toFixed(2)}${
          draft.freeDeliveryOver > 0 ? ` | ទិញលើស $${draft.freeDeliveryOver} = ហ្វ្រី` : ''
        }`;
  })();

  const baseShareUrl =
    typeof window !== 'undefined' ? window.location.href.split('?')[0] : '';

  const sched = getShopScheduleStatus(shopSettings);

  const navItems: Array<{
    id: AdminTab;
    label: string;
    shortLabel: string;
    group: 'ops' | 'biz' | 'store';
    badge?: number;
    icon: React.ReactNode;
  }> = [
    {
      id: 'orders',
      label: isEn ? 'Orders & Kitchen' : 'ការកម្ម៉ង់ & ផ្ទះបាយ',
      shortLabel: isEn ? 'Orders' : 'ការកម្ម៉ង់',
      group: 'ops',
      badge: pendingCount,
      icon: <ClipboardList className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'finance',
      label: isEn ? 'Income & Expense' : 'ចំណូល & ចំណាយ',
      shortLabel: isEn ? 'Finance' : 'ចំណូល-ចំណាយ',
      group: 'biz',
      icon: <Wallet className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'feedback',
      label: isEn ? 'Guest Feedback' : 'មតិភ្ញៀវ',
      shortLabel: isEn ? 'Reviews' : 'មតិ',
      group: 'biz',
      badge: feedbackEntries.length,
      icon: <Star className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'members',
      label: isEn ? 'Members & Points' : 'សមាជិក & ពិន្ទុ',
      shortLabel: isEn ? 'Members' : 'សមាជិក',
      group: 'biz',
      icon: <Users className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'menu',
      label: isEn ? 'Menu & Toppings' : 'ម៉ឺនុយ & Topping',
      shortLabel: isEn ? 'Menu' : 'ម៉ឺនុយ',
      group: 'store',
      icon: <Coffee className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'qr',
      label: isEn ? 'Table QR Codes' : 'QR បិទតាមតុ',
      shortLabel: 'Table QR',
      group: 'store',
      icon: <QrCode className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'settings',
      label: isEn ? 'Settings & KHQR' : 'កំណត់ហាង & KHQR',
      shortLabel: isEn ? 'Settings' : 'កំណត់ហាង',
      group: 'store',
      icon: <SlidersHorizontal className="w-4 h-4 shrink-0" />,
    },
  ];

  const activeNavItem = navItems.find((n) => n.id === activeTab) || navItems[0];

  const toggleSoundAlert = () => {
    unlockAudio();
    const nextEnabled = soundPrimed ? !voiceOrdersEnabled : true;
    setVoiceOrdersEnabled(nextEnabled);
    setSoundPrimed(true);
    try {
      localStorage.setItem('cafe_admin_voice_orders_v1', nextEnabled ? '1' : '0');
    } catch {
      // ignore storage errors
    }

    if (nextEnabled) {
      handleTestOrderVoice();
      onToast(
        isEn
          ? '🔊 Live Voice Order Alerts ON (announces drinks & table #)'
          : '🔊 បើកសំឡេងប្រកាសការកម្ម៉ង់ថ្មីហើយ (ប្រាប់ឈ្មោះភេសជ្ជៈ និងលេខតុ)'
      );
    } else {
      onToast(isEn ? '🔇 Voice Order Alerts muted' : '🔇 បានបិទសំឡេងប្រកាសការកម្ម៉ង់បណ្តោះអាសន្ន');
    }
  };

  const renderOrderCard = (o: Order, compact = false) => {
    const cust = o.customer || { name: '-', phone: '-' };
    const dDraft = driverDrafts[o.id] || {
      name: o.driverInfo?.name || '',
      phone: o.driverInfo?.phone || '',
    };
    const stripeClass =
      o.status === 'Pending'
        ? 'bg-amber-400'
        : o.status === 'Brewing'
          ? 'bg-sky-500'
          : o.status === 'Ready'
            ? 'bg-emerald-500'
            : 'bg-slate-300';

    const locationTitle =
      o.type === 'dinein'
        ? cust.tableNum && Number.isFinite(Number(cust.tableNum))
          ? `${isEn ? 'Table' : 'តុលេខ'} ${cust.tableNum}`
          : cust.tableNum || (isEn ? 'Counter' : 'បញ្ជរ')
        : `${isEn ? 'Delivery' : 'ដឹកជញ្ជូន'}${cust.distanceKm ? ` · ${cust.distanceKm} km` : ''}`;

    const totalCupsCount = (o.items || []).reduce((acc, it) => acc + Math.max(1, Number(it.qty) || 1), 0);
    const checkedCount = (o.items || []).reduce(
      (acc, _, idx) => acc + (checkedPrepItems[`${o.id}:${idx}`] ? 1 : 0),
      0
    );
    const waitMinutes =
      o.createdAt && o.status !== 'Completed'
        ? Math.max(0, Math.floor((nowMs - o.createdAt) / 60000))
        : null;
    const isUrgentWait = waitMinutes !== null && waitMinutes >= 10;
    const isWarmWait = waitMinutes !== null && waitMinutes >= 5 && waitMinutes < 10;
    const hasAssignedDriver = Boolean(o.driverInfo?.name || o.driverInfo?.phone);
    const showDriverEditor = Boolean(expandedDriverOrderIds[o.id]);

    const prevStepStatus: OrderStatus | null =
      o.status === 'Brewing'
        ? 'Pending'
        : o.status === 'Ready'
          ? 'Brewing'
          : o.status === 'Completed'
            ? 'Ready'
            : null;

    return (
      <div
        key={o.id}
        className={`min-w-0 bg-white rounded-2xl border overflow-hidden shadow-xs flex flex-col ${
          o.status === 'Pending'
            ? 'border-amber-300/90'
            : o.status === 'Ready'
              ? 'border-emerald-300/90'
              : 'border-slate-200'
        }`}
      >
        <div className={`h-1.5 w-full ${stripeClass}`} />
        <div className={compact ? 'p-3.5 sm:p-4 space-y-3 flex-1 flex flex-col' : 'p-4 sm:p-4.5 space-y-3.5 flex-1 flex flex-col'}>
          {/* High-Visibility Header: Table / Location Hero + Wait Timer + Price */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-baseline flex-wrap gap-x-2 gap-y-0.5">
                <span className="text-lg sm:text-xl font-extrabold text-[#0D4A3E] tracking-tight leading-tight">
                  {locationTitle}
                </span>
                <span className="text-xs font-semibold text-slate-500 font-mono-num tabular-nums">
                  · {totalCupsCount} {isEn ? (totalCupsCount === 1 ? 'cup' : 'cups') : 'កែវ'}
                </span>
                {waitMinutes !== null && (
                  <span
                    className={`text-xs font-bold font-mono-num tabular-nums ${
                      isUrgentWait
                        ? 'text-rose-600'
                        : isWarmWait
                          ? 'text-amber-700'
                          : 'text-slate-500'
                    }`}
                  >
                    ·{' '}
                    {waitMinutes === 0
                      ? isEn
                        ? 'Just now'
                        : 'ទើបចូល'
                      : isEn
                        ? `${waitMinutes}m ago`
                        : `រង់ចាំ ${waitMinutes} នាទី`}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1 truncate font-medium">
                <span className="font-mono-num tabular-nums text-slate-700 font-semibold">{o.id}</span>
                {' · '}
                <span className="font-mono-num tabular-nums">{o.timestamp}</span>
                {cust.name && cust.name !== '-' ? ` · ${cust.name}` : ''}
                {cust.phone ? ` (${cust.phone})` : ''}
                {' · '}
                <span>{o.payment}</span>
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="font-extrabold font-mono-num tabular-nums text-lg sm:text-xl text-slate-900 leading-tight">
                ${Number(o.grandTotal || 0).toFixed(2)}
              </p>
              <span
                className={`inline-flex items-center justify-end gap-1 text-xs font-bold mt-1 ${
                  o.paymentVerified ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                {o.paymentVerified ? (
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {o.paymentVerified
                    ? o.payment === 'Cash'
                      ? isEn
                        ? 'Cash Paid'
                        : 'បង់សាច់ប្រាក់រួច'
                      : isEn
                        ? 'Paid'
                        : 'បង់ប្រាក់រួច'
                    : isEn
                      ? 'Unpaid'
                      : 'មិនទាន់បង់'}
                </span>
              </span>
            </div>
          </div>

          {/* Payment slip / reference bar */}
          {(o.paymentRef || o.paymentSlipImg || (Boolean(o.unpaidAlertCount) && !o.paymentVerified)) && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {o.paymentRef && (
                <span className="font-mono-num text-slate-600">
                  Ref: {o.paymentRef}
                </span>
              )}
              {Boolean(o.unpaidAlertCount) && !o.paymentVerified && (
                <span className="font-bold text-amber-800 inline-flex items-center gap-1">
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>{isEn ? `Alerted ${o.unpaidAlertCount}x` : `ហៅ ${o.unpaidAlertCount} ដង`}</span>
                </span>
              )}
              {o.paymentSlipImg && (
                <button
                  type="button"
                  onClick={() => setPreviewSlipUrl(o.paymentSlipImg || null)}
                  className="inline-flex items-center gap-1.5 font-bold text-[#0D4A3E] bg-[#E8F2EF] hover:bg-[#d5ebe4] px-3 py-1.5 rounded-lg transition-colors min-h-[38px]"
                >
                  <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{isEn ? 'View Slip' : 'មើល Slip'}</span>
                </button>
              )}
            </div>
          )}

          {/* Interactive Tap-to-Checkoff Barista Prep List */}
          <div className="border-t border-b border-slate-200/80 py-1">
            {o.items.length > 1 && o.status !== 'Completed' && (
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 py-1">
                <span>{isEn ? 'Tap drink to mark prepped:' : 'ចុចលើភេសជ្ជៈដើម្បីធីកពេលធ្វើរួច៖'}</span>
                <span className="font-mono-num tabular-nums font-bold text-[#0D4A3E]">
                  {checkedCount}/{o.items.length}
                </span>
              </div>
            )}
            <div className="divide-y divide-slate-100">
              {o.items.map((i, idx) => {
                const prepKey = `${o.id}:${idx}`;
                const isDone = Boolean(checkedPrepItems[prepKey]);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() =>
                      setCheckedPrepItems((prev) => ({ ...prev, [prepKey]: !prev[prepKey] }))
                    }
                    className={`w-full text-left py-2.5 px-2 -mx-2 rounded-xl min-h-[48px] flex items-start justify-between gap-2.5 transition-colors hover:bg-slate-50 active:bg-slate-100 ${
                      isDone ? 'opacity-55' : ''
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          isDone
                            ? 'bg-[#0D4A3E] border-[#0D4A3E] text-white'
                            : 'border-slate-300 bg-white text-transparent'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </span>
                      <span className="font-mono-num tabular-nums text-base sm:text-lg font-extrabold text-[#0D4A3E] leading-snug shrink-0 min-w-[2ch]">
                        {i.qty}×
                      </span>
                      <div className="min-w-0">
                        <p
                          className={`text-sm sm:text-[15px] font-bold text-slate-900 leading-snug break-words ${
                            isDone ? 'line-through' : ''
                          }`}
                        >
                          {i.name}
                        </p>
                        {i.options && (
                          <p className="mt-1 text-xs font-semibold text-amber-950 bg-amber-50 border border-amber-200/80 rounded-md px-2 py-0.5 inline-block leading-snug">
                            {i.options}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="font-mono-num tabular-nums text-xs font-semibold text-slate-500 shrink-0 pt-0.5">
                      ${(Number(i.unitPrice || 0) * Number(i.qty || 1)).toFixed(2)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {cust.addressNote && (
            <p className="text-xs font-medium text-amber-950 bg-amber-50/70 border border-amber-200 rounded-xl px-3 py-2 leading-relaxed">
              {cust.addressNote}
            </p>
          )}

          {o.type === 'delivery' && (
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 text-xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold text-slate-700">
                  {cust.addressName || (isEn ? 'Pinned Map Location' : 'ទីតាំងលើផែនទី')}
                </span>
                {cust.coords && (
                  <a
                    href={`https://maps.google.com/?q=${cust.coords.lat},${cust.coords.lng}`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-bold underline shrink-0 text-[#0D4A3E]"
                  >
                    Maps ↗
                  </a>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenDriverConsole(o.id)}
                  className="flex-1 min-h-[42px] bg-amber-400 hover:bg-amber-500 text-slate-900 font-bold px-3 py-2 rounded-lg text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Truck className="w-4 h-4 shrink-0" />
                  <span>
                    {hasAssignedDriver
                      ? `${o.driverInfo?.name || (isEn ? 'Driver' : 'អ្នកដឹក')}${o.driverInfo?.phone ? ` (${o.driverInfo.phone})` : ''}`
                      : isEn
                        ? 'Live GPS Driver'
                        : 'អ្នកដឹក (Live GPS)'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setExpandedDriverOrderIds((prev) => ({ ...prev, [o.id]: !prev[o.id] }))
                  }
                  className="min-h-[42px] bg-white border border-slate-200 hover:bg-slate-100 px-3 py-2 rounded-lg text-xs font-bold text-slate-700 whitespace-nowrap"
                >
                  {showDriverEditor
                    ? isEn
                      ? 'Hide'
                      : 'បិទ'
                    : hasAssignedDriver
                      ? isEn
                        ? 'Edit'
                        : 'កែ'
                      : isEn
                        ? '+ Driver'
                        : '+ កំណត់អ្នកដឹក'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(`${baseShareUrl}?driver=${encodeURIComponent(o.id)}`);
                    onToast(
                      isEn ? 'Copied delivery driver link!' : 'Copy Link អ្នកដឹកជញ្ជូនរួចរាល់!'
                    );
                  }}
                  className="min-h-[42px] bg-white border border-slate-200 hover:bg-slate-100 px-3 py-2 rounded-lg text-xs font-bold text-slate-700"
                >
                  Copy
                </button>
              </div>

              {showDriverEditor && (
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-center pt-1">
                  <input
                    type="text"
                    value={dDraft.name}
                    onChange={(e) =>
                      setDriverDrafts((prev) => ({
                        ...prev,
                        [o.id]: { ...dDraft, name: e.target.value },
                      }))
                    }
                    placeholder={isEn ? 'Driver name' : 'ឈ្មោះអ្នកដឹក'}
                    className="min-h-[40px] bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-xs outline-none focus:border-[#0D4A3E]"
                  />
                  <input
                    type="tel"
                    value={dDraft.phone}
                    onChange={(e) =>
                      setDriverDrafts((prev) => ({
                        ...prev,
                        [o.id]: { ...dDraft, phone: e.target.value },
                      }))
                    }
                    placeholder={isEn ? 'Driver phone' : 'លេខអ្នកដឹក'}
                    className="min-h-[40px] bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-mono-num outline-none focus:border-[#0D4A3E]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      handleSaveDriverAssignment(o);
                      setExpandedDriverOrderIds((prev) => ({ ...prev, [o.id]: false }));
                    }}
                    className="bg-[#0D4A3E] text-white px-3.5 py-2 rounded-lg text-xs font-bold shrink-0 min-h-[40px]"
                  >
                    {isEn ? 'Save' : 'រក្សាទុក'}
                  </button>
                </div>
              )}
            </div>
          )}

          {o.feedback && (
            <div className="border-t border-slate-100 pt-2 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-700 flex items-center gap-1">
                  <MessageSquare className="w-3.5 h-3.5 text-amber-500" />
                  <span>{isEn ? 'Rating' : 'មតិភ្ញៀវ'}</span>
                </span>
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      className={`w-3.5 h-3.5 ${
                        s <= o.feedback!.rating ? 'fill-amber-400 text-amber-500' : 'text-slate-300'
                      }`}
                    />
                  ))}
                </div>
              </div>
              {o.feedback.comment && (
                <p className="text-slate-600 leading-relaxed">“{o.feedback.comment}”</p>
              )}
            </div>
          )}

          {/* Touch-First One-Hand Staff Action Zone */}
          <div className="mt-auto pt-2 space-y-2.5">
            {/* Primary Workflow Step Button (>= 52px height for fast counter tapping) */}
            <div className="flex items-stretch gap-2">
              {o.status === 'Pending' && (
                <button
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    onUpdateOrderStatus(o.id, 'Brewing');
                  }}
                  className="flex-1 min-h-[52px] bg-[#0D4A3E] hover:bg-[#09352C] active:scale-[0.99] text-white text-sm font-bold px-4 py-2.5 rounded-xl inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap"
                >
                  <Check className="w-4 h-4 shrink-0" />
                  <span>{isEn ? 'Accept & Brew' : 'ទទួលឆុងឥឡូវ'}</span>
                </button>
              )}
              {o.status === 'Brewing' && (
                <button
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    onUpdateOrderStatus(o.id, 'Ready');
                  }}
                  className="flex-1 min-h-[52px] bg-amber-400 hover:bg-amber-500 active:scale-[0.99] text-slate-900 text-sm font-bold px-4 py-2.5 rounded-xl inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap"
                >
                  <Coffee className="w-4 h-4 shrink-0" />
                  <span>{isEn ? 'Mark Ready' : 'ឆុងរួចរាល់'}</span>
                </button>
              )}
              {o.status === 'Ready' && (
                <button
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    onUpdateOrderStatus(o.id, 'Completed');
                  }}
                  className="flex-1 min-h-[52px] bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white text-sm font-bold px-4 py-2.5 rounded-xl inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{isEn ? 'Hand Over & Done' : 'ប្រគល់រួច · បញ្ចប់'}</span>
                </button>
              )}
              {o.status === 'Completed' && (
                <div className="flex-1 min-h-[44px] bg-slate-100 text-slate-600 text-xs font-bold px-3 py-2 rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{isEn ? 'Completed' : 'បានប្រគល់រួចរាល់'}</span>
                </div>
              )}
              {prevStepStatus && (
                <button
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    onUpdateOrderStatus(o.id, prevStepStatus);
                  }}
                  title={isEn ? 'Step back one status' : 'ត្រឡប់ជំហានមុន'}
                  aria-label={isEn ? 'Step back one status' : 'ត្រឡប់ជំហានមុន'}
                  className="min-h-[52px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">{isEn ? 'Back' : 'ថយ'}</span>
                </button>
              )}
            </div>

            {/* Prominent Cashier Payment Row when Unpaid */}
            {!o.paymentVerified && (
              <div className="flex flex-wrap sm:flex-nowrap items-stretch gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    unlockAudio();
                    await onMarkOrderPaid(o.id);
                  }}
                  className="flex-1 min-w-[165px] min-h-[48px] bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs sm:text-sm font-bold px-3 py-2 rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <DollarSign className="w-4 h-4 shrink-0" />
                  <span>
                    {isEn
                      ? `Mark Paid ($${Number(o.grandTotal || 0).toFixed(2)})`
                      : `ទទួលប្រាក់រួច ($${Number(o.grandTotal || 0).toFixed(2)})`}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={alertingOrderId === o.id}
                  onClick={async () => {
                    setAlertingOrderId(o.id);
                    try {
                      playUnpaidVoiceAlert({
                        audioDataUri: shopSettings.unpaidVoiceAlertAudio,
                        text: shopSettings.unpaidVoiceAlertText,
                        lang,
                        tableNum: cust.tableNum,
                        amountUsd: o.grandTotal,
                        customerName: cust.name,
                      });
                      await onSendUnpaidVoiceAlert(o);
                    } finally {
                      setAlertingOrderId(null);
                    }
                  }}
                  className="min-h-[48px] bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-bold px-3.5 py-2 rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Volume2 className="w-4 h-4 shrink-0" />
                  <span>{alertingOrderId === o.id ? '...' : isEn ? 'Remind Pay' : 'ហៅគិតលុយ'}</span>
                </button>
              </div>
            )}

            {/* Touch-Friendly Secondary Row (Speak, Receipt, Print, TG, Safe Delete) */}
            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSpeakOrder(o)}
                  disabled={speakingOrderId === o.id}
                  className="min-h-[44px] text-xs bg-[#E8F2EF] hover:bg-[#d5ebe4] text-[#0D4A3E] border border-[#0D4A3E]/20 px-3 py-1.5 rounded-xl font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  title={isEn ? 'Announce table & drinks aloud' : 'ហៅលេខតុ និងឈ្មោះភេសជ្ជៈជាសំឡេង'}
                >
                  {speakingOrderId === o.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{isEn ? 'Speak' : 'ហៅសំឡេង'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openOrderReceiptModal(o)}
                  className="min-h-[44px] text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-1.5 rounded-xl font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ReceiptText className="w-3.5 h-3.5 shrink-0" />
                  <span>{isEn ? 'Receipt' : 'វិក្កយបត្រ'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => printOrderReceipt(o)}
                  className="min-h-[44px] text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-1.5 rounded-xl font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5 shrink-0" />
                  <span>Print</span>
                </button>
                {onSendOrderToTelegram && (
                  <button
                    type="button"
                    disabled={sendingTgOrderId === o.id}
                    onClick={() => handleResendOrderToTelegram(o.id)}
                    title={isEn ? 'Send receipt to Shop Telegram' : 'ផ្ញើវិក្កយបត្រទៅ Telegram ហាង'}
                    className="min-h-[44px] text-xs bg-sky-50 hover:bg-sky-100 disabled:opacity-60 text-sky-700 px-2.5 py-1.5 rounded-xl font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    {sendingTgOrderId === o.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>TG</span>
                  </button>
                )}
                {cust.tg && (
                  <a
                    href={`https://t.me/${encodeURIComponent(cust.tg.replace('@', ''))}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-sky-600 font-semibold hover:underline px-1.5"
                  >
                    @TG
                  </a>
                )}
              </div>

              {confirmDeleteOrderId === o.id ? (
                Number(o.grandTotal || 0) > 0 ? (
                  <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
                    <button
                      type="button"
                      onClick={async () => {
                        setConfirmDeleteOrderId(null);
                        await onDeleteOrder(o.id, { keepIncome: true });
                      }}
                      className="min-h-[34px] text-[11px] bg-[#0D4A3E] hover:bg-[#09352C] text-white px-2.5 py-1 rounded-lg font-bold inline-flex items-center gap-1"
                    >
                      <Wallet className="w-3 h-3" />
                      <span>{isEn ? 'Keep Income & Del' : 'រក្សាចំណូល & លុប'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setConfirmDeleteOrderId(null);
                        await onDeleteOrder(o.id, { keepIncome: false });
                      }}
                      className="min-h-[34px] text-[11px] bg-red-600 hover:bg-red-700 text-white px-2.5 py-1 rounded-lg font-bold"
                    >
                      {isEn ? 'Del All' : 'លុបទាំងអស់'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteOrderId(null)}
                      aria-label={isEn ? 'Cancel' : 'បោះបង់'}
                      className="p-1.5 text-slate-500 hover:text-slate-800"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      setConfirmDeleteOrderId(null);
                      await onDeleteOrder(o.id, { keepIncome: false });
                    }}
                    className="min-h-[40px] text-xs px-3 py-1.5 rounded-xl font-bold inline-flex items-center gap-1 bg-red-600 text-white"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Confirm?' : 'ច្បាស់ទេ?'}</span>
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOrderId(o.id)}
                  className="min-h-[40px] min-w-[40px] p-2 rounded-xl font-bold text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors inline-flex items-center justify-center shrink-0"
                  title={isEn ? 'Delete order' : 'លុបការកម្ម៉ង់'}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F4F6F5] flex flex-col lg:flex-row overflow-x-clip">
      {/* Desktop Obsidian-Emerald Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 shrink-0 bg-[#0B1715] text-white border-r border-emerald-950/70 sticky top-0 h-screen">
        <div className="p-4 border-b border-white/10 space-y-3">
          <div className="flex items-center gap-2.5">
            <img
              src={resolveAssetUrl(shopSettings.logoImg, CAFE_ASSETS.logoEmblem)}
              alt={shopSettings.brandTitle}
              referrerPolicy="no-referrer"
              onError={(e) => handleImgFallback(e, CAFE_ASSETS.logoEmblem)}
              className="w-9 h-9 rounded-xl object-cover border border-amber-400/50 bg-[#0D4A3E] shrink-0"
            />
            <div className="min-w-0">
              <p className="font-bold text-sm text-white truncate">{shopSettings.brandTitle}</p>
              <p className="text-[10px] font-mono-num uppercase tracking-wider text-emerald-300/80">
                Operations Console
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onUpdateShopSettings({ ...shopSettings, isOpen: shopSettings.isOpen === false })}
            className={`w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 transition-colors ${
              sched.isOpen
                ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border border-emerald-400/25'
                : 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-400/30'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 truncate">
              {sched.isOpen ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              )}
              <span className="truncate">
                {sched.isOpen
                  ? isEn
                    ? 'Shop Open'
                    : 'ហាងកំពុងបើកលក់'
                  : isEn
                    ? 'Shop Closed'
                    : 'ហាងកំពុងបិទ'}
              </span>
            </span>
            <span className="text-[10px] font-mono-num opacity-80 shrink-0">
              {sched.openTime}–{sched.closeTime}
            </span>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-5">
          {(
            [
              ['ops', isEn ? 'Operations' : 'ប្រតិបត្តិការហាង'],
              ['biz', isEn ? 'Finance & CRM' : 'គណនេយ្យ & ភ្ញៀវ'],
              ['store', isEn ? 'Catalog & Setup' : 'ម៉ឺនុយ & ការកំណត់'],
            ] as const
          ).map(([groupKey, groupTitle]) => (
            <div key={groupKey} className="space-y-1">
              <p className="px-2.5 text-[10px] font-bold uppercase tracking-wider text-emerald-200/45">
                {groupTitle}
              </p>
              {navItems
                .filter((item) => item.group === groupKey)
                .map((item) => {
                  const isCurrent = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`w-full px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${
                        isCurrent
                          ? 'bg-[#0D4A3E] text-white shadow-xs border border-emerald-400/20'
                          : 'text-slate-300 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className={isCurrent ? 'text-amber-300' : 'text-slate-400'}>
                          {item.icon}
                        </span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span
                          className={`px-1.5 py-0.5 rounded-md font-mono-num tabular-nums text-[10px] font-bold shrink-0 ${
                            isCurrent ? 'bg-amber-400 text-slate-900' : 'bg-white/10 text-white'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              {groupKey === 'ops' && (
                <button
                  type="button"
                  onClick={onOpenDriverPortal}
                  className="w-full px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white flex items-center justify-between gap-2 transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Truck className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="truncate">{isEn ? 'Driver Portal' : 'ផ្ទាំងអ្នកដឹកជញ្ជូន'}</span>
                  </span>
                  {activeDeliveryCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-md bg-amber-400/20 text-amber-300 font-mono-num tabular-nums text-[10px] font-bold shrink-0">
                      {activeDeliveryCount}
                    </span>
                  )}
                </button>
              )}
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-2">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={toggleSoundAlert}
              className={`px-2.5 py-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                soundPrimed && voiceOrdersEnabled
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                  : !voiceOrdersEnabled
                    ? 'bg-white/10 text-slate-300 border border-white/15'
                    : 'bg-amber-400 text-slate-900 hover:bg-amber-300'
              }`}
              title={isEn ? 'Toggle & test voice order announcements' : 'បើក/បិទ សំឡេងប្រកាសការកម្ម៉ង់'}
            >
              {!voiceOrdersEnabled ? (
                <VolumeX className="w-3.5 h-3.5 shrink-0" />
              ) : soundPrimed ? (
                <BellRing className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">
                {!voiceOrdersEnabled
                  ? isEn
                    ? 'Voice Off'
                    : 'បិទសំលេង'
                  : soundPrimed
                    ? isEn
                      ? 'Voice On'
                      : 'ហៅតុបើក'
                    : isEn
                      ? 'Voice'
                      : 'សំលេងតុ'}
              </span>
            </button>
            {onChangeLang && (
              <button
                type="button"
                onClick={() => onChangeLang(isEn ? 'km' : 'en')}
                className="bg-white/10 hover:bg-white/15 text-white px-2.5 py-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5"
              >
                <Globe className="w-3.5 h-3.5 text-amber-300" />
                <span>{isEn ? 'ខ្មែរ' : 'EN'}</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onExit}
            className="w-full bg-white/10 hover:bg-rose-600/90 text-slate-200 hover:text-white py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
            <span>{isEn ? 'Exit to Storefront' : 'ចេញទៅមើលហាង'}</span>
          </button>
        </div>
      </aside>

      {/* Main Operations Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Sticky Top Operations Header */}
        <header className="no-print sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 sm:px-5 lg:px-6 h-14 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => onUpdateShopSettings({ ...shopSettings, isOpen: shopSettings.isOpen === false })}
              className={`lg:hidden px-2.5 py-1.5 rounded-lg text-[11px] font-bold shrink-0 inline-flex items-center gap-1 ${
                sched.isOpen ? 'bg-[#E8F2EF] text-[#0D4A3E]' : 'bg-rose-100 text-rose-700'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>{sched.isOpen ? (isEn ? 'Open' : 'បើក') : isEn ? 'Closed' : 'បិទ'}</span>
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="hidden lg:flex w-7 h-7 rounded-lg bg-[#E8F2EF] text-[#0D4A3E] items-center justify-center shrink-0">
                {activeNavItem.icon}
              </span>
              <h1 className="font-bold text-sm sm:text-base text-slate-900 truncate">
                {activeNavItem.label}
              </h1>
            </div>
            <span className="hidden sm:inline-flex items-center gap-1 text-xs font-mono-num tabular-nums text-slate-500 border-l border-slate-200 pl-2.5">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              <span>{posClock}</span>
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleSoundAlert}
              className={`lg:hidden px-2 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                soundPrimed && voiceOrdersEnabled
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : !voiceOrdersEnabled
                    ? 'bg-slate-100 text-slate-500 border border-slate-200'
                    : 'bg-amber-400 text-slate-900'
              }`}
              aria-label={isEn ? 'Voice Alerts' : 'សំលេងប្រកាសតុ'}
            >
              {!voiceOrdersEnabled ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : soundPrimed ? (
                <BellRing className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>
            {onChangeLang && (
              <button
                type="button"
                onClick={() => onChangeLang(isEn ? 'km' : 'en')}
                className="lg:hidden bg-slate-100 text-slate-700 px-2 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1"
              >
                <Globe className="w-3.5 h-3.5 text-[#0D4A3E]" />
                <span>{isEn ? 'ខ្មែរ' : 'EN'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onExit}
              className="lg:hidden bg-slate-900 text-white px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>{isEn ? 'Shop' : 'ហាង'}</span>
            </button>
          </div>
        </header>

        {/* Mobile / Tablet Secondary Horizontal Nav Strip (includes Driver quick access) */}
        <div className="lg:hidden no-print bg-white border-b border-slate-200 px-3 py-2 flex gap-1.5 overflow-x-auto hide-scrollbar">
          {navItems.map((item) => {
            const isCurrent = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors ${
                  isCurrent
                    ? 'bg-[#0D4A3E] text-white'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.icon}
                <span>{item.shortLabel}</span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`px-1 rounded font-mono-num text-[10px] ${
                      isCurrent ? 'bg-amber-400 text-slate-900' : 'bg-white text-slate-700'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onOpenDriverPortal}
            className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 bg-amber-50 text-amber-900 border border-amber-200"
          >
            <Truck className="w-4 h-4 shrink-0" />
            <span>{isEn ? 'Driver' : 'អ្នកដឹក'}</span>
            {activeDeliveryCount > 0 && (
              <span className="px-1 rounded bg-amber-400 text-slate-900 font-mono-num text-[10px]">
                {activeDeliveryCount}
              </span>
            )}
          </button>
        </div>

        {/* Main Workspace Body */}
        <div className="max-w-[1440px] w-full mx-auto p-3 sm:p-5 lg:p-6 pb-28 lg:pb-8 space-y-4 sm:space-y-5">
      {!serverPersistent && !getFirebaseBase(shopSettings.firebaseUrl) && (
        <div className="no-print bg-amber-50 border border-amber-300 text-amber-950 p-3.5 rounded-xl text-xs space-y-1.5">
          <p className="font-bold">
            {isEn
              ? '⚠️ Persistent storage (Cloudflare KV or Firebase) is not connected yet!'
              : '⚠️ មិនទាន់បានភ្ជាប់ Database ផ្ទុកទិន្នន័យអចិន្ត្រៃយ៍ (Cloudflare KV ឬ Firebase) ទេ!'}
          </p>
          <p className="text-[11px] leading-relaxed">
            {isEn
              ? 'Without persistent storage, edited images and menus may not appear on other users’ devices. Connect either option:'
              : 'បើមិនទាន់ភ្ជាប់ទេ រូបភាព និងម៉ឺនុយដែលអ្នកកែប្រែអាចមិនបង្ហាញលើទូរស័ព្ទអ្នកផ្សេងឡើយ។ សូមភ្ជាប់តាមវិធីមួយណាក៏បាន៖'}
          </p>
          <ul className="text-[11px] list-disc pl-4 space-y-0.5">
            <li>
              <strong>{isEn ? 'Option 1:' : 'វិធីទី ១៖'}</strong>{' '}
              {isEn
                ? 'In Cloudflare Workers → Settings → Bindings → add KV Namespace named '
                : 'ក្នុង Cloudflare Workers → Settings → Bindings → បន្ថែម KV Namespace ឈ្មោះ '}
              <code className="font-mono-num bg-amber-100 px-1 rounded">CAFE_KV</code>
            </li>
            <li>
              <strong>{isEn ? 'Option 2:' : 'វិធីទី ២៖'}</strong>{' '}
              {isEn
                ? 'Open the Settings tab and paste your Firebase Realtime DB URL, then click Save.'
                : 'ចូលផ្ទាំង «កំណត់ហាង» ហើយបិទភ្ជាប់ Firebase Realtime DB URL រួចចុច រក្សាទុក (ដំណើរការភ្លាម ១០០%)។'}
            </li>
          </ul>
        </div>
      )}

      {/* Pre-Launch Shop Checklist (only expanded/prominent if items need setup) */}
      {(launchReadyCount < launchChecks.length || showChecklist) && (
        <div className="no-print bg-white border border-slate-200 rounded-xl p-3 sm:px-4 space-y-2.5">
          <button
            type="button"
            onClick={() => setShowChecklist((v) => !v)}
            className="w-full flex items-center justify-between gap-2 text-left"
          >
            <div className="flex items-center gap-2 min-w-0">
              {launchReadyCount === launchChecks.length ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
              )}
              <span className="text-xs font-bold text-slate-900 truncate">
                {isEn
                  ? `Shop Opening Readiness: ${launchReadyCount}/${launchChecks.length} Ready`
                  : `ការត្រៀមដំណើរការក្នុងហាង៖ ${launchReadyCount}/${launchChecks.length} រួចរាល់`}
              </span>
            </div>
            <span className="text-[11px] font-bold text-[#0D4A3E] shrink-0">
              {showChecklist ? (isEn ? 'Hide' : 'បិទ') : isEn ? 'Check All' : 'ពិនិត្យលម្អិត'}
            </span>
          </button>
          {showChecklist && (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2 border-t border-slate-100">
              {launchChecks.map((chk) => (
                <button
                  key={chk.id}
                  type="button"
                  onClick={() => {
                    if (chk.id === 'open' && !chk.ok) {
                      onUpdateShopSettings({ ...shopSettings, isOpen: true });
                    } else {
                      setActiveTab(chk.tab);
                    }
                  }}
                  className={`p-2 rounded-lg border text-left text-[11px] font-semibold flex items-center justify-between gap-2 transition-colors ${
                    chk.ok
                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100'
                  }`}
                >
                  <span className="truncate inline-flex items-center gap-1.5">
                    {chk.ok ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    )}
                    <span className="truncate">{chk.label}</span>
                  </span>
                  {!chk.ok && (
                    <span className="font-bold underline shrink-0">
                      {chk.id === 'open' ? (isEn ? 'Open' : 'បើក') : isEn ? 'Setup' : 'កំណត់'}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Crisp 4-Card KPI Strip */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="bg-white p-3 sm:p-4 rounded-xl border border-slate-200 border-t-2 border-t-[#0D4A3E] flex items-center justify-between gap-2 shadow-xs">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500 truncate">
              {isEn
                ? `Today (${todayOrders.length}${archivedTodayEntries.length > 0 ? `+${archivedTodayEntries.length} saved` : ''})`
                : `ថ្ងៃនេះ (${todayOrders.length}${archivedTodayEntries.length > 0 ? ` +${archivedTodayEntries.length} រក្សាទុក` : ' កម្ម៉ង់'})`}
            </p>
            <p className="text-lg sm:text-xl font-bold font-mono-num tabular-nums text-[#0D4A3E] mt-0.5 truncate">
              ${todayRevenue.toFixed(2)}
            </p>
          </div>
          <div className="hidden sm:flex w-9 h-9 rounded-lg bg-[#E8F2EF] text-[#0D4A3E] items-center justify-center shrink-0">
            <DollarSign className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white p-3 sm:p-4 rounded-xl border border-slate-200 border-t-2 border-t-amber-500 flex items-center justify-between gap-2 shadow-xs">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500 truncate">
              {isEn
                ? `All Sales (${orders.length}${archivedOrderEntries.length > 0 ? `+${archivedOrderEntries.length} saved` : ''})`
                : `សរុប (${orders.length}${archivedOrderEntries.length > 0 ? ` +${archivedOrderEntries.length} រក្សាទុក` : ' កម្ម៉ង់'})`}
            </p>
            <p className="text-lg sm:text-xl font-bold font-mono-num tabular-nums text-slate-900 mt-0.5 truncate">
              ${totalRevenue.toFixed(2)}
            </p>
          </div>
          <div className="hidden sm:flex w-9 h-9 rounded-lg bg-amber-50 text-amber-600 items-center justify-center shrink-0">
            <ShoppingBag className="w-4 h-4" />
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setActiveTab('orders');
            setOrderFilter('Unpaid');
          }}
          className={`text-left p-3 sm:p-4 rounded-xl border border-t-2 flex items-center justify-between gap-2 shadow-xs transition-colors ${
            unpaidOrdersCount > 0
              ? 'bg-rose-50/50 border-rose-200 border-t-rose-500 hover:bg-rose-50'
              : 'bg-white border-slate-200 border-t-slate-300 hover:bg-slate-50'
          }`}
        >
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-600 truncate">
              {isEn ? `Unpaid (${unpaidOrdersCount})` : `មិនទាន់គិតលុយ (${unpaidOrdersCount})`}
            </p>
            <p
              className={`text-lg sm:text-xl font-bold font-mono-num tabular-nums mt-0.5 truncate ${
                unpaidOrdersCount > 0 ? 'text-rose-600' : 'text-slate-900'
              }`}
            >
              ${unpaidAmountUsd.toFixed(2)}
            </p>
          </div>
          <div className="hidden sm:flex w-9 h-9 rounded-lg bg-rose-100/80 text-rose-600 items-center justify-center shrink-0">
            <Volume2 className="w-4 h-4" />
          </div>
        </button>

        <div className="bg-white p-3 sm:p-4 rounded-xl border border-slate-200 border-t-2 border-t-sky-500 flex items-center justify-between gap-2 shadow-xs">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500 truncate">
              {isEn ? `Members (${displayedMembers.length})` : `សមាជិក (${displayedMembers.length})`}
            </p>
            <p className="text-xs sm:text-sm font-bold font-mono-num tabular-nums text-slate-900 mt-1 truncate flex items-center gap-1">
              <Banknote className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>${cashRevenue.toFixed(0)} · QR ${khqrRevenue.toFixed(0)}</span>
            </p>
          </div>
          <div className="hidden sm:flex w-9 h-9 rounded-lg bg-sky-50 text-sky-600 items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </div>
        </div>
      </div>

      <AnimatePresence mode="wait">
      {/* Orders Tab */}
      {activeTab === 'orders' && (
        <motion.div
          key="tab-orders"
          initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={shouldReduceMotion ? undefined : { opacity: 0, y: -6 }}
          transition={{ duration: 0.2 }}
          className="space-y-4"
        >
          {/* Primary Touch-Friendly Staff Counter & Voice Control Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 space-y-3 shadow-xs">
            {/* Row 1: Calm Voice Quick Switch + Expandable Settings & Counter Tools */}
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2">
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={toggleSoundAlert}
                  className={`col-span-2 sm:col-span-1 min-h-[44px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                    voiceOrdersEnabled
                      ? 'bg-[#0D4A3E] text-white hover:bg-[#09352C]'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200'
                  }`}
                >
                  {voiceOrdersEnabled ? (
                    <BellRing className="w-4 h-4 text-amber-300 shrink-0" />
                  ) : (
                    <VolumeX className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {voiceOrdersEnabled
                      ? isEn
                        ? 'Order Voice: ON'
                        : 'សំឡេងហៅតុ៖ បើក'
                      : isEn
                        ? 'Order Voice: OFF'
                        : 'សំឡេងហៅតុ៖ បិទ'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleTestOrderVoice()}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#E8F2EF] hover:bg-[#d5ebe4] text-[#0D4A3E] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Play className="w-4 h-4 shrink-0" />
                  <span>{isEn ? 'Test Voice' : 'សាកសំឡេង'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowVoiceControls((v) => !v)}
                  className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 border whitespace-nowrap transition-colors ${
                    showVoiceControls
                      ? 'bg-[#E8F2EF] border-[#0D4A3E]/30 text-[#0D4A3E]'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Volume2 className="w-4 h-4 shrink-0" />
                  <span>{isEn ? 'Voice Settings' : 'កែសំឡេង'}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowCounterOpsDrawer((v) => !v)}
                  className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 border whitespace-nowrap transition-colors ${
                    showCounterOpsDrawer
                      ? 'bg-amber-50 border-amber-300 text-amber-900'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Truck className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {isEn
                      ? `Delivery & Alerts (${activeDeliveryCount})`
                      : `ដឹកជញ្ជូន & រោទ៍ (${activeDeliveryCount})`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowSalesReport((v) => !v)}
                  className={`min-h-[44px] text-xs px-3 py-2 rounded-xl font-bold inline-flex items-center justify-center gap-1.5 border whitespace-nowrap transition-colors ${
                    showSalesReport
                      ? 'bg-[#0D4A3E] text-white border-[#0D4A3E]'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <BarChart3 className="w-4 h-4 shrink-0" />
                  <span className="truncate">{isEn ? 'Sales & Excel' : 'របាយការណ៍ & Excel'}</span>
                </button>
              </div>
            </div>

            {showVoiceControls && (
              <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-bold text-slate-600">
                  {isEn ? 'Speaker:' : 'សំឡេង៖'}
                </span>
                <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200">
                  {(
                    [
                      ['Kore', isEn ? 'Female' : 'ស្រីច្បាស់'],
                      ['Charon', isEn ? 'Male' : 'ប្រុសច្បាស់'],
                      ['Puck', isEn ? 'Bright' : 'រស់រវើក'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        handleSelectVoiceName(id);
                        handleTestOrderVoice(id, orderVoicePace);
                      }}
                      className={`min-h-[38px] px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                        orderVoiceName === id
                          ? 'bg-white text-[#0D4A3E] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <span className="text-xs font-bold text-slate-600 ml-1">
                  {isEn ? 'Speed:' : 'ល្បឿន៖'}
                </span>
                <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200">
                  {(
                    [
                      ['clear', isEn ? 'Extra Clear' : 'យឺត ច្បាស់'],
                      ['normal', isEn ? 'Normal' : 'ធម្មតា'],
                    ] as const
                  ).map(([pace, label]) => (
                    <button
                      key={pace}
                      type="button"
                      onClick={() => {
                        handleSelectVoicePace(pace);
                        handleTestOrderVoice(orderVoiceName, pace);
                      }}
                      className={`min-h-[38px] px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                        orderVoicePace === pace
                          ? 'bg-white text-[#0D4A3E] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {showCounterOpsDrawer && (
              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={onOpenDriverPortal}
                      className="min-h-[40px] bg-[#0D4A3E] hover:bg-[#09352C] text-white text-xs font-bold px-3.5 py-2 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Truck className="w-4 h-4 text-amber-300" />
                      <span>
                        {isEn
                          ? `Driver Portal (${activeDeliveryCount})`
                          : `ផ្ទាំងអ្នកដឹក (${activeDeliveryCount})`}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(`${baseShareUrl}?driver=1`);
                        onToast(
                          isEn ? '✓ Copied Driver Portal link!' : '✓ បាន Copy Link ផ្ទាំងអ្នកដឹករួចរាល់!'
                        );
                      }}
                      className="min-h-[40px] bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-3 py-2 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Copy Driver Link' : 'Copy Link'}</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-500">
                      {isEn ? `Unpaid Alert (${unpaidOrdersCount}):` : `ដាស់តឿនមិនទាន់បង់ (${unpaidOrdersCount}):`}
                    </span>
                    <label className="min-h-[40px] inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 cursor-pointer whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={Boolean(shopSettings.unpaidAutoAlertEnabled)}
                        onChange={(e) =>
                          persistShopSettingPatch({ unpaidAutoAlertEnabled: e.target.checked })
                        }
                        className="rounded accent-[#0D4A3E]"
                      />
                      <span>{isEn ? 'Auto Timer' : 'រោទ៍អូតូ'}</span>
                    </label>
                    {shopSettings.unpaidAutoAlertEnabled && (
                      <select
                        value={shopSettings.unpaidAlertMinutes || 10}
                        onChange={(e) =>
                          persistShopSettingPatch({ unpaidAlertMinutes: Number(e.target.value) || 10 })
                        }
                        className="min-h-[40px] bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-xl text-xs font-bold text-slate-800"
                      >
                        <option value={3}>3 {isEn ? 'min' : 'នាទី'}</option>
                        <option value={5}>5 {isEn ? 'min' : 'នាទី'}</option>
                        <option value={10}>10 {isEn ? 'min' : 'នាទី'}</option>
                        <option value={15}>15 {isEn ? 'min' : 'នាទី'}</option>
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        playUnpaidVoiceAlert({
                          audioDataUri: shopSettings.unpaidVoiceAlertAudio,
                          text: voiceTextDraft || shopSettings.unpaidVoiceAlertText,
                          lang,
                          tableNum: 1,
                          amountUsd: 3.5,
                        });
                        onToast(isEn ? '🔊 Playing test unpaid alert' : '🔊 កំពុងសាកល្បងសារទារប្រាក់...');
                      }}
                      className="min-h-[40px] bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold px-3 py-1.5 rounded-xl inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Test' : 'សាក'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowVoiceStudio((prev) => !prev)}
                      className={`min-h-[40px] text-xs font-bold px-3 py-1.5 rounded-xl inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                        showVoiceStudio
                          ? 'bg-amber-500 text-white'
                          : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200'
                      }`}
                    >
                      <Mic className="w-3.5 h-3.5" />
                      <span>{showVoiceStudio ? (isEn ? 'Hide Clip' : 'បិទ') : isEn ? 'Record Clip' : 'ថតសំឡេង'}</span>
                    </button>
                  </div>
                </div>

                {showVoiceStudio && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={savingVoiceConfig}
                        onClick={handleStartVoiceRecording}
                        className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
                          isRecordingVoice
                            ? 'bg-red-600 hover:bg-red-700 text-white'
                            : 'bg-[#0D4A3E] hover:bg-[#09352C] text-white'
                        }`}
                      >
                        <Mic className="w-4 h-4" />
                        <span>
                          {isRecordingVoice
                            ? isEn
                              ? `Stop (${recordingSeconds}s / 12s)`
                              : `ឈប់ថត (${recordingSeconds}s / 12s)`
                            : isEn
                              ? 'Record Shop Voice (12s)'
                              : 'ថតសំលេងម្ចាស់ហាង (12s)'}
                        </span>
                      </button>
                      {shopSettings.unpaidVoiceAlertAudio && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              playUnpaidVoiceAlert({
                                audioDataUri: shopSettings.unpaidVoiceAlertAudio,
                                speakFallback: false,
                              })
                            }
                            className="min-h-[40px] bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1"
                          >
                            <Play className="w-3.5 h-3.5" />
                            <span>{isEn ? 'Play Recording' : 'ស្តាប់សំលេងថត'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => persistShopSettingPatch({ unpaidVoiceAlertAudio: '' })}
                            className="min-h-[40px] bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1"
                          >
                            <VolumeX className="w-3.5 h-3.5" />
                            <span>{isEn ? 'Clear Clip' : 'លុបសំលេងថត'}</span>
                          </button>
                        </>
                      )}
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-bold text-slate-600 block">
                        {isEn
                          ? 'Auto-Spoken Unpaid Reminder Text:'
                          : 'អត្ថបទអានសំលេងទារប្រាក់ (ប្រើ {table} សម្រាប់តុ, {amount} សម្រាប់ទឹកប្រាក់)៖'}
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={voiceTextDraft}
                          onChange={(e) => setVoiceTextDraft(e.target.value)}
                          placeholder={
                            isEn
                              ? 'Excuse me Table {table}, please complete payment of ${amount}.'
                              : 'សូមអភ័យទោស ភ្ញៀវតុលេខ {table} ភ្លេចទូទាត់ប្រាក់ {amount} ដុល្លារហើយ សូមមេត្តាគិតលុយផង!'
                          }
                          className="flex-1 min-w-0 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs"
                        />
                        <button
                          type="button"
                          disabled={savingVoiceConfig}
                          onClick={handleSaveVoiceAlertConfig}
                          className="min-h-[40px] bg-[#0D4A3E] hover:bg-[#09352C] text-white px-4 py-2 rounded-xl text-xs font-bold shrink-0"
                        >
                          {savingVoiceConfig
                            ? isEn
                              ? 'Saving...'
                              : 'កំពុងរក្សាទុក...'
                            : isEn
                              ? 'Save Text'
                              : 'រក្សាទុក'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Row 2: Big Touch Status Tabs + Dine-In/Delivery Filter + View Mode + Search */}
            <div className="pt-2.5 border-t border-slate-100 space-y-2.5">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <div className="flex gap-1.5 overflow-x-auto hide-scrollbar pb-0.5 w-full lg:w-auto min-w-0">
                  {(
                    [
                      { id: 'All', label: isEn ? `Active Board (${orders.length})` : `ទាំងអស់ (${orders.length})` },
                      { id: 'Pending', label: isEn ? `New (${pendingCount})` : `ចូលថ្មី (${pendingCount})` },
                      { id: 'Brewing', label: isEn ? `Brewing (${brewingCount})` : `កំពុងឆុង (${brewingCount})` },
                      { id: 'Ready', label: isEn ? `Ready (${readyCount})` : `រួចរាល់ (${readyCount})` },
                      {
                        id: 'Unpaid',
                        label: `${isEn ? 'Unpaid' : 'មិនទាន់បង់'}${unpaidOrdersCount > 0 ? ` (${unpaidOrdersCount})` : ''}`,
                      },
                      { id: 'Completed', label: `${getOrderStatusText('Completed', lang)} (${completedOrdersCount})` },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setOrderFilter(st.id)}
                      className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-colors ${
                        orderFilter === st.id
                          ? st.id === 'Unpaid'
                            ? 'bg-red-600 text-white'
                            : st.id === 'Pending'
                              ? 'bg-amber-400 text-slate-900'
                              : 'bg-[#0D4A3E] text-white'
                          : 'bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
                  {/* Quick Dine-in vs Delivery Filter */}
                  <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200">
                    {(
                      [
                        ['all', isEn ? 'All Types' : 'ទាំងពីរ'],
                        ['dinein', isEn ? 'Table' : 'នៅហាង'],
                        ['delivery', isEn ? 'Delivery' : 'ដឹកជញ្ជូន'],
                      ] as const
                    ).map(([tId, tLbl]) => (
                      <button
                        key={tId}
                        type="button"
                        onClick={() => setOrderTypeFilter(tId)}
                        className={`min-h-[38px] px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                          orderTypeFilter === tId
                            ? 'bg-white text-[#0D4A3E] shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {tLbl}
                      </button>
                    ))}
                  </div>

                  <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setOrderViewMode('board')}
                      className={`min-h-[38px] px-3 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                        orderViewMode === 'board'
                          ? 'bg-white text-[#0D4A3E] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Columns3 className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Board' : 'ក្តារ ៣ ជួរ'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrderViewMode('grid')}
                      className={`min-h-[38px] px-3 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                        orderViewMode === 'grid'
                          ? 'bg-white text-[#0D4A3E] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Large Cards' : 'កាតធំងាយចុច'}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (completedOrdersCount === 0) {
                        onToast(isEn ? 'No completed orders to clear.' : 'មិនទាន់មានការកម្ម៉ង់រួចរាល់សម្រាប់សម្អាតទេ។');
                        return;
                      }
                      if (!confirmClearCompleted) {
                        setConfirmClearCompleted(true);
                        return;
                      }
                      setConfirmClearCompleted(false);
                      onClearCompletedOrders();
                    }}
                    className={`min-h-[44px] text-xs px-3 py-2 rounded-xl font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                      confirmClearCompleted
                        ? 'bg-[#0D4A3E] text-white'
                        : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>
                      {confirmClearCompleted
                        ? isEn
                          ? `Confirm Clear & Keep Income (${completedOrdersCount})`
                          : `បញ្ជាក់សម្អាត & រក្សាចំណូល (${completedOrdersCount})`
                        : isEn
                          ? `Clear Done${completedOrdersCount > 0 ? ` (${completedOrdersCount})` : ''}`
                          : `សម្អាតដែលរួច${completedOrdersCount > 0 ? ` (${completedOrdersCount})` : ''}`}
                    </span>
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder={
                    isEn
                      ? 'Search table #, drink name, Order ID, or customer...'
                      : 'ស្វែងរកតាម លេខតុ, ឈ្មោះភេសជ្ជៈ, លេខកម្ម៉ង់ ឬឈ្មោះភ្ញៀវ...'
                  }
                  className="w-full min-h-[44px] pl-10 pr-10 py-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-xl text-sm outline-none focus:border-[#0D4A3E]"
                />
                {orderSearch && (
                  <button
                    type="button"
                    onClick={() => setOrderSearch('')}
                    aria-label={isEn ? 'Clear search' : 'សម្អាត'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-slate-200 hover:bg-slate-300 text-slate-600 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {pendingKhqrSessions.length > 0 && (
            <div className="bg-sky-50 border border-sky-200 rounded-2xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-sky-950 flex items-center gap-1.5">
                  <QrCode className="w-4 h-4 text-[#E1232E] shrink-0" />
                  <span>
                    {isEn
                      ? `Pending KHQR Payments (${pendingKhqrSessions.length})`
                      : `ការទូទាត់ KHQR កំពុងរង់ចាំអនុម័ត (${pendingKhqrSessions.length})`}
                  </span>
                </p>
                <span className="text-xs font-semibold text-sky-800">
                  {isEn ? 'Approve on Web or Telegram' : 'អនុម័តលើវេបសាយ ឬ Telegram'}
                </span>
              </div>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {pendingKhqrSessions.map((sess) => {
                  const amtDisplay =
                    sess.currency === 'KHR'
                      ? `${Math.round(sess.expectedAmount).toLocaleString()} ៛ ($${sess.expectedAmountUsd.toFixed(2)})`
                      : `$${sess.expectedAmountUsd.toFixed(2)}`;
                  const busy = decidingSessionId === sess.id;
                  return (
                    <div
                      key={sess.id}
                      className="bg-white border border-sky-200/80 rounded-xl p-3.5 space-y-2.5 shadow-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 font-mono-num truncate">
                            {sess.billNumber}{' '}
                            <span className="text-xs font-sans font-semibold text-sky-700">
                              ·{' '}
                              {sess.status === 'awaiting_owner'
                                ? isEn
                                  ? 'Requested'
                                  : 'ភ្ញៀវផ្ញើសំណើ'
                                : isEn
                                  ? 'Scanning QR'
                                  : 'កំពុងស្កេន QR'}
                            </span>
                          </p>
                          <p className="text-xs text-slate-600 truncate mt-0.5">
                            {sess.customerName || (isEn ? 'Guest' : 'ភ្ញៀវ')}{' '}
                            {sess.customerPhone ? `(${sess.customerPhone})` : ''}
                          </p>
                          {sess.transactionRef && (
                            <p className="text-[11px] font-mono-num text-slate-500 truncate">
                              Ref: {sess.transactionRef}
                            </p>
                          )}
                        </div>
                        <span className="font-bold font-mono-num text-sm text-[#E1232E] shrink-0">
                          {amtDisplay}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDecideKhqr(sess.id, 'approve')}
                          className="flex-1 min-h-[44px] bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold px-3 py-2 rounded-xl whitespace-nowrap"
                        >
                          ✅ {isEn ? 'Approve Paid' : 'ប្រាក់ចូលគ្រប់ & អនុម័ត'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDecideKhqr(sess.id, 'amount_mismatch')}
                          className="min-h-[44px] bg-amber-100 hover:bg-amber-200 disabled:opacity-60 text-amber-900 text-xs font-bold px-3 py-2 rounded-xl whitespace-nowrap"
                        >
                          ⚠️ {isEn ? 'Short' : 'ខ្វះលុយ'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDecideKhqr(sess.id, 'reject')}
                          className="min-h-[44px] bg-red-50 hover:bg-red-100 disabled:opacity-60 text-red-700 text-xs font-bold px-3 py-2 rounded-xl whitespace-nowrap"
                        >
                          ❌ {isEn ? 'Reject' : 'បដិសេធ'}
                        </button>
                        {sess.slipImg && (
                          <button
                            type="button"
                            onClick={() => setPreviewSlipUrl(sess.slipImg || null)}
                            className="min-h-[44px] bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-3 py-2 rounded-xl whitespace-nowrap"
                          >
                            {isEn ? 'Slip' : 'មើល Slip'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {showSalesReport && (
            <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 space-y-3 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                  {(
                    [
                      ['today', isEn ? 'Today' : 'ថ្ងៃនេះ'],
                      ['7d', isEn ? '7 Days' : '7 ថ្ងៃ'],
                      ['30d', isEn ? '30 Days' : '30 ថ្ងៃ'],
                      ['all', isEn ? 'All Time' : 'ទាំងអស់'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setReportRange(id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                        reportRange === id
                          ? 'bg-white text-[#0D4A3E] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (!reportOrders.length) {
                        onToast(
                          isEn
                            ? 'No orders in this range to export.'
                            : 'មិនទាន់មានការកម្ម៉ង់ក្នុងរយៈពេលនេះសម្រាប់ទាញយកទេ!'
                        );
                        return;
                      }
                      exportSalesWorkbookXlsx({
                        shopName: shopSettings.shopName || shopSettings.brandTitle,
                        brandTitle: shopSettings.brandTitle,
                        lang,
                        rangeLabel: reportRange,
                        orders: reportOrders,
                        topItems: salesReportSummary.topItems,
                        khrRate: Math.max(100, Number(shopSettings.khqrKhrRate) || 4100),
                      });
                      onToast(
                        isEn
                          ? '✓ Exported formatted Sales Excel (.xlsx)!'
                          : '✓ បានទាញយករបាយការណ៍លក់ Excel (.xlsx) យ៉ាងស្អាត!'
                      );
                    }}
                    className="bg-[#0D4A3E] hover:bg-[#09352C] text-white text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>{isEn ? 'Excel (.xlsx)' : 'ទាញយក Excel (.xlsx)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportOrdersCsv(reportOrders)}
                    className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Orders CSV' : 'CSV'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportItemsCsv}
                    className="bg-[#E8F2EF] hover:bg-[#d5ebe4] text-[#0D4A3E] text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Best Sellers CSV' : 'លក់ដាច់ CSV'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('finance')}
                    className="bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5"
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Income & Expense' : 'ចំណូល-ចំណាយ'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="bg-slate-50 rounded-xl p-2.5">
                  <p className="text-[10px] text-slate-500">{isEn ? 'Orders / Items' : 'វិក្កយបត្រ / កែវ'}</p>
                  <p className="font-bold font-mono-num text-slate-900 mt-0.5">
                    {salesReportSummary.count} · {salesReportSummary.totalCups}
                  </p>
                </div>
                <div className="bg-[#E8F2EF]/60 rounded-xl p-2.5">
                  <p className="text-[10px] text-[#0D4A3E]">{isEn ? 'Gross Revenue' : 'ចំណូលសរុប'}</p>
                  <p className="font-bold font-mono-num text-[#0D4A3E] mt-0.5">
                    ${salesReportSummary.revenue.toFixed(2)}
                  </p>
                  {archivedReportSummary.count > 0 && (
                    <p className="text-[10px] text-emerald-800/80 font-mono-num mt-0.5 truncate">
                      {isEn
                        ? `Includes +$${archivedReportSummary.revenue.toFixed(2)} (${archivedReportSummary.count} saved)`
                        : `រួមទាំង +$${archivedReportSummary.revenue.toFixed(2)} (${archivedReportSummary.count} រក្សាទុក)`}
                    </p>
                  )}
                </div>
                <div className="bg-slate-50 rounded-xl p-2.5">
                  <p className="text-[10px] text-slate-500">{isEn ? 'Verified Paid' : 'ទូទាត់រួច'}</p>
                  <p className="font-bold font-mono-num text-emerald-700 mt-0.5">
                    ${salesReportSummary.paidRevenue.toFixed(2)}
                  </p>
                </div>
                <div className="bg-slate-50 rounded-xl p-2.5">
                  <p className="text-[10px] text-slate-500">{isEn ? 'Avg Ticket / Disc.' : 'មធ្យម/វិក្កយបត្រ'}</p>
                  <p className="font-bold font-mono-num text-slate-900 mt-0.5">
                    ${salesReportSummary.avgTicket.toFixed(2)}
                    {salesReportSummary.discountTotal > 0 && (
                      <span className="text-[10px] text-slate-500 font-normal">
                        {' '}
                        (-${salesReportSummary.discountTotal.toFixed(2)})
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {salesReportSummary.topItems.length > 0 && (
                <div className="pt-1 border-t border-slate-100 space-y-1.5">
                  <p className="text-xs font-bold text-slate-700">
                    {isEn ? 'Top Selling Items:' : 'មុខទំនិញលក់ដាច់ជាងគេ៖'}
                  </p>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                    {salesReportSummary.topItems.slice(0, 6).map((item, idx) => (
                      <div
                        key={item.name}
                        className="bg-slate-50 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="truncate font-semibold text-slate-800">
                          {idx + 1}. {item.name}
                        </span>
                        <span className="font-mono-num font-bold text-[#0D4A3E] shrink-0">
                          {item.qty}x · ${item.sales.toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {!filteredOrders.length ? (
            <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center text-slate-400 text-sm">
              {orderSearch.trim() || orderTypeFilter !== 'all'
                ? isEn
                  ? 'No orders match your filter.'
                  : 'រកមិនឃើញវិក្កយបត្រដែលត្រូវនឹងការស្វែងរកទេ'
                : isEn
                  ? 'No orders yet'
                  : 'មិនមានការកម្ម៉ង់ទេ'}
            </div>
          ) : orderViewMode === 'board' && (orderFilter === 'All' || orderFilter === 'Unpaid') ? (
            <div className="space-y-4">
              {/* 3-Column Active Barista Board (Pending -> Brewing -> Ready); collapses empty queues on Phone */}
              <div className="grid lg:grid-cols-3 gap-4 items-start">
                {(() => {
                  const cols = [
                    {
                      key: 'Pending',
                      title: isEn ? '1. New Orders' : '១. ចូលថ្មី · រង់ចាំទទួល',
                      headerBorder: 'border-amber-300 text-amber-950',
                      items: filteredOrders.filter((o) => o.status === 'Pending'),
                    },
                    {
                      key: 'Brewing',
                      title: isEn ? '2. Brewing Now' : '២. កំពុងឆុង / រៀបចំ',
                      headerBorder: 'border-sky-300 text-sky-950',
                      items: filteredOrders.filter((o) => o.status === 'Brewing'),
                    },
                    {
                      key: 'Ready',
                      title: isEn ? '3. Ready to Serve' : '៣. រួចរាល់ · ហៅភ្ញៀវ',
                      headerBorder: 'border-emerald-300 text-emerald-950',
                      items: filteredOrders.filter((o) => o.status === 'Ready'),
                    },
                  ] as const;
                  const hasAnyActive = cols.some((c) => c.items.length > 0);
                  return cols.map((col) => (
                    <div
                      key={col.key}
                      className={`bg-slate-100/80 border border-slate-200/80 rounded-2xl p-3 space-y-3 ${
                        hasAnyActive && col.items.length === 0 ? 'hidden lg:block' : ''
                      }`}
                    >
                      <div className={`flex items-center justify-between px-1 pb-2 border-b ${col.headerBorder}`}>
                        <span className="text-sm font-extrabold">{col.title}</span>
                        <span className="font-mono-num tabular-nums text-sm font-extrabold">
                          {col.items.length}
                        </span>
                      </div>
                      {col.items.length === 0 ? (
                        <div className="bg-white/60 border border-dashed border-slate-200 rounded-xl py-8 text-center text-xs text-slate-400">
                          {isEn ? 'Queue empty' : 'មិនទាន់មាន'}
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {col.items.map((ord) => renderOrderCard(ord, true))}
                        </div>
                      )}
                    </div>
                  ));
                })()}
              </div>

              {/* Clean Collapsible Completed Drawer so finished orders never crowd active queue */}
              {(() => {
                const completedList = filteredOrders.filter((o) => o.status === 'Completed');
                if (completedList.length === 0) return null;
                return (
                  <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowCompletedDrawer((v) => !v)}
                      className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50 transition-colors"
                    >
                      <span className="text-xs sm:text-sm font-bold text-slate-700 inline-flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>
                          {isEn
                            ? `Completed Orders (${completedList.length})`
                            : `ការកម្ម៉ង់ដែលបានប្រគល់រួច (${completedList.length})`}
                        </span>
                      </span>
                      <span className="text-xs font-bold text-[#0D4A3E] inline-flex items-center gap-1 shrink-0">
                        <span>{showCompletedDrawer ? (isEn ? 'Hide' : 'បិទ') : isEn ? 'Show' : 'មើលទាំងអស់'}</span>
                      </span>
                    </button>
                    {showCompletedDrawer && (
                      <div className="p-4 pt-2 border-t border-slate-100 grid md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                        {completedList.map((ord) => renderOrderCard(ord, true))}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {filteredOrders.map((ord) => renderOrderCard(ord, false))}
            </div>
          )}
        </motion.div>
      )}

      {/* Income & Expense Tab */}
      {activeTab === 'finance' && (
        <motion.div
          key="tab-finance"
          initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={shouldReduceMotion ? undefined : { opacity: 0, y: -6 }}
          transition={{ duration: 0.2 }}
        >
          <AdminFinanceTab
            lang={lang}
            adminToken={adminToken}
            shopSettings={shopSettings}
            orders={orders}
            entries={financeEntries}
            onEntriesChange={onFinanceEntriesChange}
            onRequireReauth={onRequireReauth}
            onViewOrderReceipt={(orderId) => setViewingReceiptOrderId(orderId)}
            onToast={onToast}
          />
        </motion.div>
      )}

      {/* Customer Feedback Tab */}
      {activeTab === 'feedback' && (
        <motion.div
          key="tab-feedback"
          initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={shouldReduceMotion ? undefined : { opacity: 0, y: -6 }}
          transition={{ duration: 0.2 }}
          className="space-y-4"
        >
          <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                <Star className="w-6 h-6 fill-amber-400 text-amber-500" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-[#0D4A3E]">
                  {isEn
                    ? `Customer Ratings & Reviews (${feedbackEntries.length})`
                    : `ការវាយតម្លៃ & មតិយោបល់ភ្ញៀវ (${feedbackEntries.length})`}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isEn
                    ? 'From storefront reviews, receipts, and completed orders'
                    : 'ប្រមូលបានពីការវាយតម្លៃលើ Website, វិក្កយបត្រ និងការកម្ម៉ង់'}
                </p>
              </div>
            </div>
            <div className="bg-[#E8F2EF] px-4 py-2 rounded-xl text-center">
              <p className="text-[10px] font-bold text-[#0D4A3E]">
                {isEn ? 'Average Score' : 'ពិន្ទុមធ្យម (Average)'}
              </p>
              <p className="text-lg font-bold font-mono-num text-[#0D4A3E]">
                ★ {feedbackEntries.length ? averageRating.toFixed(1) : '0.0'} / 5.0
              </p>
            </div>
          </div>

          {!feedbackEntries.length ? (
            <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-2">
              <MessageSquare className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-500">
                {isEn ? 'No customer reviews yet' : 'មិនទាន់មានការវាយតម្លៃពីភ្ញៀវនៅឡើយទេ'}
              </p>
              <p className="text-xs text-slate-400">
                {isEn
                  ? 'Customers can rate directly from the website Reviews section, their receipt, or Profile.'
                  : 'ភ្ញៀវអាចផ្ញើផ្កាយ និងមតិយោបល់ដោយផ្ទាល់នៅលើផ្ទាំង Website, លើវិក្កយបត្រ ឬក្នុងប្រវត្តិគណនី។'}
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-3.5">
              {feedbackEntries.map((fb) => (
                <div
                  key={fb.key}
                  className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2.5 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-slate-900 truncate">{fb.customerName}</p>
                      <p className="text-[11px] text-slate-500 font-mono-num">
                        {fb.orderId ? `${fb.orderId} · ` : isEn ? 'Shop Review · ' : 'វាយតម្លៃហាង · '}
                        {fb.dateLabel}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="flex items-center gap-0.5 bg-amber-50 px-2 py-1 rounded-lg border border-amber-200/70">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            className={`w-3.5 h-3.5 ${
                              s <= fb.rating ? 'fill-amber-400 text-amber-500' : 'text-slate-300'
                            }`}
                          />
                        ))}
                      </div>
                      {fb.source === 'storefront' && fb.reviewId && onDeleteReview && (
                        <button
                          type="button"
                          onClick={() => void onDeleteReview(fb.reviewId!)}
                          title={isEn ? 'Delete review' : 'លុបការវាយតម្លៃ'}
                          className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  {fb.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold text-[#0D4A3E]">
                      {fb.tags.map((tg, i) => (
                        <span key={i} className="bg-[#E8F2EF] px-2 py-0.5 rounded-md">
                          {tg}
                        </span>
                      ))}
                    </div>
                  )}
                  {fb.comment ? (
                    <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded-xl leading-relaxed">
                      “{fb.comment}”
                    </p>
                  ) : (
                    <p className="text-xs text-slate-400 italic">
                      {isEn
                        ? `No written comment (${fb.rating}/5 stars)`
                        : `គ្មានមតិជាអក្សរ (ផ្តល់ពិន្ទុផ្កាយ ${fb.rating}/5)`}
                    </p>
                  )}
                  {fb.itemsSummary && (
                    <p className="text-[11px] text-slate-500 truncate">
                      {isEn ? 'Items: ' : 'ទំនិញ៖ '}
                      {fb.itemsSummary}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </motion.div>
      )}

      {/* Menu & Toppings Tab */}
      {activeTab === 'menu' && (
        <motion.div
          key="tab-menu"
          initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={shouldReduceMotion ? undefined : { opacity: 0, y: -6 }}
          transition={{ duration: 0.2 }}
          className="space-y-4"
        >
          {/* Top Quick Action Bar for Self-Service Menu Management */}
          <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-xs sm:text-sm text-slate-900">
                  {isEn
                    ? 'Self-Service Menu & Toppings Manager'
                    : 'គ្រប់គ្រងម៉ឺនុយ (បន្ថែម លុប កែប្រែ និងស្តារម៉ឺនុយដើម)'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {isEn
                    ? 'Add custom drinks/food, pick presets, edit prices/stock, or remove items anytime'
                    : 'បន្ថែមភេសជ្ជៈ/អាហារថ្មី រើសម៉ឺនុយស្រាប់ កែតម្លៃ/ស្តុក ឬដកចេញភ្លាមៗដោយខ្លួនឯង'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  resetMenuForm();
                  menuFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isEn ? 'Add New Item' : 'ថែមម៉ឺនុយថ្មី'}</span>
              </button>
              <button
                type="button"
                onClick={() => menuListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="lg:hidden bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1"
              >
                <ClipboardList className="w-3.5 h-3.5 text-[#0D4A3E]" />
                <span>
                  {isEn ? `Items (${menuItems.length})` : `បញ្ជីម៉ឺនុយ (${menuItems.length})`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShowPresetPicker((prev) => !prev)}
                className="bg-[#0D4A3E] hover:bg-[#09352C] text-white text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>
                  {showPresetPicker
                    ? isEn
                      ? 'Hide Presets'
                      : 'បិទម៉ឺនុយស្រាប់'
                    : isEn
                      ? 'Ready Presets'
                      : 'រើសម៉ឺនុយស្រាប់'}
                </span>
              </button>
              {confirmRestoreDefaults ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleRestoreDefaultMenu}
                    className="bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold px-2.5 py-2 rounded-xl"
                  >
                    {isEn ? 'Confirm Restore' : 'បញ្ជាក់ស្តារដើម'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRestoreDefaults(false)}
                    className="bg-slate-100 text-slate-600 text-xs font-bold px-2 py-2 rounded-xl"
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmRestoreDefaults(true)}
                  className="bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Restore Defaults' : 'ស្តារម៉ឺនុយដើម'}</span>
                </button>
              )}
            </div>
          </div>

          {showPresetPicker && (
            <div className="bg-white p-4 rounded-2xl border-2 border-[#0D4A3E]/30 space-y-3 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#0D4A3E]">
                  {isEn
                    ? `Select items to add (${selectedPresetIds.length} selected)`
                    : `ធីកជ្រើសរើសម៉ឺនុយ (${selectedPresetIds.length} មុខ)`}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const newOnes = MENU_PRESET_TEMPLATES.filter(
                        (p) =>
                          !existingMenuNameSet.has(p.name.toLowerCase()) &&
                          !existingMenuNameSet.has(p.nameEn.toLowerCase())
                      ).map((p) => p.presetId);
                      setSelectedPresetIds(newOnes);
                    }}
                    className="text-[11px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-1.5 rounded-lg"
                  >
                    {isEn ? 'Select All New' : 'រើសមុខថ្មីទាំងអស់'}
                  </button>
                  <button
                    type="button"
                    disabled={selectedPresetIds.length === 0}
                    onClick={handleAddSelectedPresets}
                    className="text-xs font-bold bg-[#0D4A3E] disabled:opacity-50 text-white px-3.5 py-1.5 rounded-xl flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {isEn
                        ? `Add Selected (${selectedPresetIds.length})`
                        : `ដាក់ចូលម៉ឺនុយ (${selectedPresetIds.length})`}
                    </span>
                  </button>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {MENU_PRESET_TEMPLATES.map((tpl) => {
                  const checked = selectedPresetIds.includes(tpl.presetId);
                  const alreadyAdded =
                    existingMenuNameSet.has(tpl.name.toLowerCase()) ||
                    existingMenuNameSet.has(tpl.nameEn.toLowerCase());
                  return (
                    <button
                      key={tpl.presetId}
                      type="button"
                      onClick={() =>
                        setSelectedPresetIds((prev) =>
                          prev.includes(tpl.presetId)
                            ? prev.filter((id) => id !== tpl.presetId)
                            : [...prev, tpl.presetId]
                        )
                      }
                      className={`text-left p-2.5 rounded-xl border transition-all flex items-center gap-2.5 ${
                        checked
                          ? 'bg-[#E8F2EF] border-[#0D4A3E]'
                          : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                          checked ? 'bg-[#0D4A3E] border-[#0D4A3E] text-white' : 'bg-white border-slate-300'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5" />}
                      </span>
                      <img
                        src={resolveAssetUrl(tpl.img, CAFE_ASSETS.icedLatte)}
                        alt={tpl.nameEn}
                        onError={(e) => handleImgFallback(e, CAFE_ASSETS.icedLatte)}
                        className="w-10 h-10 rounded-lg object-cover shrink-0 bg-white"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="font-bold text-xs text-slate-900 truncate">
                            {isEn ? tpl.nameEn : tpl.name}
                          </p>
                          {alreadyAdded && (
                            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded shrink-0">
                              {isEn ? 'Added' : 'មានហើយ'}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">
                          {isEn ? tpl.name : tpl.nameEn} · ${tpl.price.toFixed(2)}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
            {/* Left Column: Add/Edit Bilingual Item + Toppings */}
            <div className="min-w-0 space-y-4">
              <div ref={menuFormRef} className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200">
                <h3 className="font-bold text-sm mb-3 text-[#0D4A3E] break-words">
                  {editId
                    ? `${isEn ? 'Edit Item' : 'កែប្រែ'}៖ ${itemName || itemNameEn}`
                    : isEn
                      ? '+ Add New Drink / Food'
                      : '+ បន្ថែមភេសជ្ជៈ / អាហារថ្មី'}
                </h3>

                <form onSubmit={handleSaveMenuItem} className="space-y-2.5">
                  <select
                    value={itemType}
                    onChange={(e) => setItemType(e.target.value as ItemType)}
                    className="w-full min-w-0 px-3 py-2 border border-slate-200 rounded-xl text-base sm:text-xs bg-white font-semibold"
                  >
                    <option value="drink">
                      {isEn
                        ? '☕ Drink (Hot/Iced, Size, Sugar, Ice, Topping)'
                        : '☕ ភេសជ្ជៈ (ក្តៅ/ត្រជាក់, Size, ផ្អែម, ទឹកកក, Topping)'}
                    </option>
                    <option value="food">
                      {isEn ? '🍜 Food / Noodles / Bakery' : '🍜 ចំណីអាហារ / មី / នំ'}
                    </option>
                  </select>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                        {isEn ? 'Name (Khmer) *' : 'ឈ្មោះភាសាខ្មែរ *'}
                      </label>
                      <input
                        type="text"
                        required={!itemNameEn.trim()}
                        value={itemName}
                        onChange={(e) => setItemName(e.target.value)}
                        placeholder={isEn ? 'e.g. កាហ្វេទឹកកក' : 'ឧ. កាហ្វេទឹកដោះគោទឹកកក'}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-base sm:text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                        {isEn ? 'Name (English)' : 'ឈ្មោះភាសាអង់គ្លេស (EN)'}
                      </label>
                      <input
                        type="text"
                        value={itemNameEn}
                        onChange={(e) => setItemNameEn(e.target.value)}
                        placeholder="e.g. Iced Caramel Latte"
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-base sm:text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <div className="min-w-0">
                      <label className="text-[10px] font-bold text-slate-500 block mb-0.5 truncate">
                        {isEn ? 'Price ($) *' : 'តម្លៃ ($) *'}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={itemPrice}
                        onChange={(e) => setItemPrice(e.target.value)}
                        placeholder="2.50"
                        className="w-full min-w-0 px-2.5 py-2 border border-slate-200 rounded-xl text-base sm:text-xs font-mono-num"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="text-[10px] font-bold text-slate-500 block mb-0.5 truncate">
                        {isEn ? 'Discount %' : 'បញ្ចុះតម្លៃ %'}
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="90"
                        value={itemDiscount}
                        onChange={(e) => setItemDiscount(e.target.value)}
                        placeholder="0"
                        className="w-full min-w-0 px-2.5 py-2 border border-slate-200 rounded-xl text-base sm:text-xs font-mono-num"
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-1 min-w-0">
                      <label className="text-[10px] font-bold text-slate-500 block mb-0.5 truncate">
                        {isEn ? 'Stock Qty' : 'ស្តុក (ទុកទំនេរ=គ្មានកំណត់)'}
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={itemStockQty}
                        onChange={(e) => setItemStockQty(e.target.value)}
                        placeholder={isEn ? 'Unlimited' : 'គ្មានកំណត់'}
                        className="w-full min-w-0 px-2.5 py-2 border border-slate-200 rounded-xl text-base sm:text-xs font-mono-num"
                      />
                    </div>
                  </div>

                  {/* Category quick-select (Owner editable: add / remove) + custom input */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[10px] font-bold text-slate-500 block">
                        {isEn
                          ? 'Category (Click to pick, × to remove, or Add below)'
                          : 'ប្រភេទមុខទំនិញ (ចុចរើស, × ដកចេញ ឬបន្ថែមថ្មី)'}
                      </label>
                      <button
                        type="button"
                        disabled={savingCategoryPresets}
                        onClick={handleResetCategoryPresets}
                        className="text-[10px] font-bold text-[#0D4A3E] hover:underline flex items-center gap-0.5 shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{isEn ? 'Reset' : 'លំនាំដើម'}</span>
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeCategoryPresets.map((c) => {
                        const selected = itemCat === c.value;
                        return (
                          <div
                            key={c.value}
                            className={`inline-flex items-center rounded-lg border overflow-hidden transition-colors ${
                              selected
                                ? 'bg-[#0D4A3E] text-white border-[#0D4A3E]'
                                : 'bg-slate-50 text-slate-700 border-slate-200'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setItemCat(c.value);
                                setItemCatEn(c.valueEn);
                              }}
                              className="px-2.5 py-1.5 text-[11px] font-bold text-left"
                            >
                              {isEn ? c.labelEn : c.labelKm}
                            </button>
                            <button
                              type="button"
                              disabled={savingCategoryPresets}
                              aria-label={isEn ? `Remove ${c.labelEn}` : `ដកប្រភេទ ${c.labelKm} ចេញ`}
                              onClick={() => handleRemoveCategoryPreset(c.value)}
                              className={`px-1.5 py-1.5 border-l transition-colors ${
                                selected
                                  ? 'border-white/25 hover:bg-red-500/80 text-white/90'
                                  : 'border-slate-200 hover:bg-red-50 hover:text-red-600 text-slate-400'
                              }`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}
                      {!activeCategoryPresets.length && (
                        <span className="text-[11px] text-slate-400 italic">
                          {isEn ? 'No category presets yet — add one below.' : 'មិនទាន់មានប្រភេទស្រាប់ទេ — បន្ថែមខាងក្រោម!'}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-1.5 bg-slate-50 p-2 rounded-xl border border-slate-200/80">
                      <input
                        type="text"
                        value={newCatKm}
                        onChange={(e) => setNewCatKm(e.target.value)}
                        placeholder={isEn ? 'New category (Khmer/Local)' : 'បន្ថែមឈ្មោះប្រភេទ (ឧ. តែបៃតង)'}
                        className="w-full min-w-0 bg-white px-2.5 py-1.5 border border-slate-200 rounded-lg text-base sm:text-[11px]"
                      />
                      <input
                        type="text"
                        value={newCatEn}
                        onChange={(e) => setNewCatEn(e.target.value)}
                        placeholder={isEn ? 'English label (optional)' : 'ឈ្មោះអង់គ្លេស (ស្រេចចិត្ត)'}
                        className="w-full min-w-0 bg-white px-2.5 py-1.5 border border-slate-200 rounded-lg text-base sm:text-[11px]"
                      />
                      <button
                        type="button"
                        disabled={savingCategoryPresets}
                        onClick={handleAddCategoryPreset}
                        className="bg-[#0D4A3E] hover:bg-[#09352C] text-white px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Add Preset' : 'បន្ថែម'}</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      value={itemCat}
                      onChange={(e) => {
                        setItemCat(e.target.value);
                        if (!itemCatEn) setItemCatEn(e.target.value);
                      }}
                      placeholder={isEn ? 'Category e.g. Coffee, Matcha...' : 'ប្រភេទ (ឧ. Coffee, Matcha, Food & Noodles)'}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-base sm:text-xs"
                    />
                  </div>

                  {/* Image URL + File + Quick Stock Photo Picker */}
                  <div className="space-y-1.5 bg-slate-50 p-2.5 rounded-xl border border-slate-200/80">
                    <label className="text-[10px] font-bold text-slate-600 block">
                      {isEn ? 'Photo (URL, Upload, or Preset)' : 'រូបភាព (Link, Upload ឬរើសរូបស្រាប់)'}
                    </label>
                    <div className="flex gap-1.5 overflow-x-auto pb-1">
                      {STOCK_IMAGE_CHOICES.map((st) => (
                        <button
                          key={st.labelEn}
                          type="button"
                          onClick={() => setItemImg(st.url)}
                          className={`shrink-0 p-1 rounded-lg border text-center ${
                            itemImg === st.url
                              ? 'border-[#0D4A3E] bg-[#E8F2EF]'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <img
                            src={st.url}
                            alt={st.labelEn}
                            className="w-9 h-9 rounded-md object-cover mx-auto"
                          />
                          <span className="text-[9px] font-bold block mt-0.5 text-slate-700">
                            {isEn ? st.labelEn : st.labelKm}
                          </span>
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      inputMode="url"
                      value={itemImg.startsWith('data:') ? '' : itemImg}
                      onChange={(e) => setItemImg(e.target.value)}
                      placeholder={isEn ? 'Image URL or /assets/...' : 'Link រូបភាព ឬ /assets/...'}
                      className="w-full min-w-0 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                    />
                    <div className="flex items-center gap-2 min-w-0">
                      {itemImg && (
                        <img
                          src={resolveAssetUrl(itemImg, CAFE_ASSETS.icedLatte)}
                          alt="Preview"
                          onError={(e) => handleImgFallback(e, CAFE_ASSETS.icedLatte)}
                          className="w-12 h-12 rounded-lg object-cover border shrink-0 bg-white"
                        />
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.currentTarget.value = '';
                          if (f) {
                            compressImageFile(f, 400, (b) => setItemImg(b), onToast);
                          }
                        }}
                        className="text-xs min-w-0 flex-1 w-full"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2">
                    <textarea
                      rows={2}
                      value={itemDesc}
                      onChange={(e) => setItemDesc(e.target.value)}
                      placeholder={isEn ? 'Description (Khmer)...' : 'ពិពណ៌នា (ខ្មែរ)...'}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                    />
                    <textarea
                      rows={2}
                      value={itemDescEn}
                      onChange={(e) => setItemDescEn(e.target.value)}
                      placeholder={isEn ? 'Description (English)...' : 'ពិពណ៌នា (អង់គ្លេស EN)...'}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                    />
                  </div>

                  <div className="flex flex-wrap gap-3 pt-1 text-xs">
                    <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={itemAvailable}
                        onChange={(e) => setItemAvailable(e.target.checked)}
                        className="accent-[#0D4A3E] w-4 h-4"
                      />
                      <span>{isEn ? 'Available' : 'មានក្នុងស្តុក'}</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 font-semibold text-amber-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={itemFeatured}
                        onChange={(e) => setItemFeatured(e.target.checked)}
                        className="accent-amber-500 w-4 h-4"
                      />
                      <span>★ {isEn ? 'Featured' : 'ណែនាំពិសេស'}</span>
                    </label>
                  </div>

                  <div className="flex gap-2 pt-1">
                    <button
                      type="submit"
                      className="flex-1 bg-[#0D4A3E] text-white font-bold py-2.5 rounded-xl text-xs"
                    >
                      {editId
                        ? isEn
                          ? 'Save Changes'
                          : 'រក្សាទុកការកែប្រែ'
                        : isEn
                          ? '+ Add to Menu'
                          : '+ រក្សាទុកទំនិញថ្មី'}
                    </button>
                    {editId && (
                      <button
                        type="button"
                        onClick={resetMenuForm}
                        className="px-3 bg-slate-200 rounded-xl text-xs font-bold"
                      >
                        {isEn ? 'Cancel' : 'បោះបង់'}
                      </button>
                    )}
                  </div>
                </form>
              </div>

              {/* Toppings Section (Bilingual) */}
              <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200">
                <h3 className="font-bold text-sm mb-2 text-[#0D4A3E]">
                  {isEn ? 'Manage Toppings' : 'គ្រប់គ្រង Topping'}
                </h3>
                <form onSubmit={handleAddTopping} className="space-y-1.5 mb-3">
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      required={!newTopNameEn.trim()}
                      value={newTopName}
                      onChange={(e) => setNewTopName(e.target.value)}
                      placeholder={isEn ? 'Name (Khmer)' : 'ឈ្មោះ (ខ្មែរ)'}
                      className="w-full min-w-0 px-2.5 py-1.5 border border-slate-200 rounded-xl text-xs"
                    />
                    <input
                      type="text"
                      value={newTopNameEn}
                      onChange={(e) => setNewTopNameEn(e.target.value)}
                      placeholder={isEn ? 'Name (English)' : 'ឈ្មោះ (English)'}
                      className="w-full min-w-0 px-2.5 py-1.5 border border-slate-200 rounded-xl text-xs"
                    />
                  </div>
                  <div className="flex gap-1.5 min-w-0">
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      required
                      value={newTopPrice}
                      onChange={(e) => setNewTopPrice(e.target.value)}
                      placeholder="$0.50"
                      className="min-w-0 flex-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-xl text-xs font-mono-num"
                    />
                    <button
                      type="submit"
                      className="bg-[#0D4A3E] text-white px-3.5 py-1.5 rounded-xl text-xs font-bold shrink-0 whitespace-nowrap"
                    >
                      + {isEn ? 'Add' : 'បន្ថែម'}
                    </button>
                  </div>
                </form>
                <div className="space-y-1.5">
                  {toppings.map((t) => {
                    const isEditingTop = editingToppingId === String(t.id);
                    if (isEditingTop) {
                      return (
                        <div
                          key={t.id}
                          className="bg-amber-50/70 border border-amber-200 p-2 rounded-xl space-y-1.5 text-xs"
                        >
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              type="text"
                              value={editTopName}
                              onChange={(e) => setEditTopName(e.target.value)}
                              placeholder={isEn ? 'Name (KM)' : 'ឈ្មោះ (ខ្មែរ)'}
                              className="w-full min-w-0 bg-white px-2 py-1 border border-slate-200 rounded-lg text-xs"
                            />
                            <input
                              type="text"
                              value={editTopNameEn}
                              onChange={(e) => setEditTopNameEn(e.target.value)}
                              placeholder={isEn ? 'Name (EN)' : 'ឈ្មោះ (EN)'}
                              className="w-full min-w-0 bg-white px-2 py-1 border border-slate-200 rounded-lg text-xs"
                            />
                          </div>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              step="0.05"
                              min="0"
                              value={editTopPrice}
                              onChange={(e) => setEditTopPrice(e.target.value)}
                              placeholder="0.50"
                              className="min-w-0 flex-1 bg-white px-2 py-1 border border-slate-200 rounded-lg text-xs font-mono-num"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveEditTopping(t.id)}
                              className="bg-[#0D4A3E] text-white px-2.5 py-1 rounded-lg font-bold"
                            >
                              ✓ {isEn ? 'Save' : 'រក្សាទុក'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingToppingId(null)}
                              className="bg-slate-200 text-slate-700 px-2 py-1 rounded-lg font-bold"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      );
                    }
                    return (
                      <div
                        key={t.id}
                        className="flex items-center justify-between gap-2 bg-slate-50 px-3 py-1.5 rounded-xl text-xs"
                      >
                        <span className="truncate min-w-0">
                          <strong>{getToppingName(t, lang)}</strong>{' '}
                          {t.nameEn && t.name && t.name !== t.nameEn && (
                            <span className="text-[10px] text-slate-400">
                              ({isEn ? t.name : t.nameEn})
                            </span>
                          )}{' '}
                          <span className="font-mono-num">(+${Number(t.price).toFixed(2)})</span>
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            title={isEn ? 'Edit topping' : 'កែប្រែ Topping'}
                            onClick={() => {
                              setEditingToppingId(String(t.id));
                              setEditTopName(t.name || '');
                              setEditTopNameEn(t.nameEn || '');
                              setEditTopPrice(String(t.price ?? 0));
                            }}
                            className="p-1 rounded bg-amber-100 text-amber-800 hover:bg-amber-200"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await onUpdateToppings(
                                toppings.map((x) => (x.id === t.id ? { ...x, available: !x.available } : x))
                              );
                              notifyMenuSyncResult(
                                res,
                                t.available
                                  ? isEn
                                    ? 'Marked topping out of stock'
                                    : 'បានដាក់ Topping អស់ស្តុក'
                                  : isEn
                                    ? 'Marked topping in stock'
                                    : 'បានដាក់ Topping មានក្នុងស្តុក'
                              );
                            }}
                            className={`px-2 py-0.5 rounded font-bold ${
                              t.available ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'
                            }`}
                          >
                            {t.available ? (isEn ? 'In Stock' : 'មាន') : isEn ? 'Out' : 'អស់'}
                          </button>
                          <button
                            type="button"
                            title={isEn ? 'Remove topping' : 'ដក Topping ចេញ'}
                            onClick={async () => {
                              const res = await onUpdateToppings(toppings.filter((x) => x.id !== t.id));
                              notifyMenuSyncResult(
                                res,
                                isEn ? '✓ Removed topping' : '✓ បានដក Topping ចេញហើយ'
                              );
                            }}
                            className="p-1 rounded bg-red-50 hover:bg-red-100 text-red-600 font-bold"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right Column: Menu List with Search, Filters, Undo, and Multi-Select Bulk Controls */}
            <div ref={menuListRef} className="lg:col-span-2 min-w-0 bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 h-fit space-y-3">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <h3 className="font-bold text-sm">
                  {isEn ? `All Menu Items (${menuItems.length})` : `បញ្ជីទំនិញទាំងអស់ (${menuItems.length})`}
                </h3>
                {confirmClearMenu ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        setConfirmClearMenu(false);
                        setSelectedMenuIds([]);
                        const res = await onUpdateMenu([]);
                        notifyMenuSyncResult(
                          res,
                          isEn ? 'Cleared all menu items!' : 'បានលុបម៉ឺនុយទាំងអស់!'
                        );
                      }}
                      className="text-xs bg-red-600 text-white font-bold px-3 py-1 rounded-xl whitespace-nowrap"
                    >
                      {isEn ? 'Confirm Clear' : 'បញ្ជាក់លុប'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearMenu(false)}
                      className="text-xs bg-slate-100 text-slate-600 font-bold px-2.5 py-1 rounded-xl whitespace-nowrap"
                    >
                      {isEn ? 'Cancel' : 'បោះបង់'}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearMenu(true)}
                    className="text-xs bg-red-50 text-red-600 font-bold px-3 py-1 rounded-xl shrink-0 whitespace-nowrap"
                  >
                    {isEn ? 'Clear All' : 'លុបទាំងអស់'}
                  </button>
                )}
              </div>

              {lastDeletedMenuItem && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <span className="text-amber-950 font-semibold truncate">
                    {isEn
                      ? `Removed "${getMenuName(lastDeletedMenuItem.item, lang)}"`
                      : `បានដក «${getMenuName(lastDeletedMenuItem.item, lang)}» ចេញ`}
                  </span>
                  <button
                    type="button"
                    onClick={handleUndoDeleteMenuItem}
                    className="bg-[#0D4A3E] text-white font-bold px-2.5 py-1 rounded-lg inline-flex items-center gap-1 shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{isEn ? 'Undo' : 'ត្រឡប់វិញ'}</span>
                  </button>
                </div>
              )}

              {/* Search & Filters */}
              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={menuSearch}
                      onChange={(e) => setMenuSearch(e.target.value)}
                      placeholder={isEn ? 'Search menu (KM / EN)...' : 'ស្វែងរកទំនិញ (ខ្មែរ / អង់គ្លេស)...'}
                      className="w-full min-w-0 pl-8 pr-3 py-1.5 border border-slate-200 rounded-xl text-xs outline-none focus:border-[#0D4A3E]"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1 shrink-0">
                    {(
                      [
                        ['all', isEn ? 'All' : 'ទាំងអស់'],
                        ['drink', isEn ? 'Drinks' : 'ភេសជ្ជៈ'],
                        ['food', isEn ? 'Food' : 'អាហារ'],
                      ] as const
                    ).map(([tId, tLabel]) => (
                      <button
                        key={tId}
                        type="button"
                        onClick={() => setMenuTypeFilter(tId)}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap ${
                          menuTypeFilter === tId
                            ? 'bg-[#0D4A3E] text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {tLabel}
                      </button>
                    ))}
                  </div>
                </div>

                {existingCategories.length > 0 && (
                  <div className="flex gap-1.5 overflow-x-auto hide-scrollbar pb-1">
                    {['All', ...existingCategories].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setMenuCatFilter(c)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap ${
                          menuCatFilter === c
                            ? 'bg-amber-400 text-slate-900 font-bold'
                            : 'bg-slate-50 border border-slate-200 text-slate-600'
                        }`}
                      >
                        {c === 'All' ? (isEn ? 'All Categories' : 'គ្រប់ប្រភេទ') : getMenuCategoryLabel(c, lang)}
                      </button>
                    ))}
                  </div>
                )}

                {/* Bulk Multi-select Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200/80 px-3 py-2 rounded-xl text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      const visibleIds = filteredMenuItems.map((m) => String(m.id));
                      const allSelected =
                        visibleIds.length > 0 && visibleIds.every((id) => selectedMenuIds.includes(id));
                      setSelectedMenuIds(allSelected ? [] : visibleIds);
                    }}
                    className="font-bold text-slate-700 inline-flex items-center gap-1.5"
                  >
                    {filteredMenuItems.length > 0 &&
                    filteredMenuItems.every((m) => selectedMenuIds.includes(String(m.id))) ? (
                      <CheckSquare className="w-4 h-4 text-[#0D4A3E]" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400" />
                    )}
                    <span>
                      {isEn
                        ? `Select (${selectedMenuIds.length})`
                        : `ជ្រើសរើស (${selectedMenuIds.length})`}
                    </span>
                  </button>

                  {selectedMenuIds.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleBulkMenuAction('available')}
                        className="bg-emerald-100 text-emerald-800 px-2 py-1 rounded-lg font-bold"
                      >
                        {isEn ? 'Available' : 'ដាក់មាន'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBulkMenuAction('soldout')}
                        className="bg-amber-100 text-amber-800 px-2 py-1 rounded-lg font-bold"
                      >
                        {isEn ? 'Sold Out' : 'ដាក់អស់'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBulkMenuAction('featured')}
                        className="bg-amber-50 border border-amber-200 text-amber-800 px-2 py-1 rounded-lg font-bold"
                      >
                        ★ {isEn ? 'Featured' : 'ណែនាំ'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBulkMenuAction('delete')}
                        className="bg-red-100 text-red-700 px-2 py-1 rounded-lg font-bold"
                      >
                        {isEn ? 'Delete' : 'លុប'}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2.5">
                {!filteredMenuItems.length ? (
                  <p className="text-center text-xs text-slate-400 py-8">
                    {isEn ? 'No menu items match this filter.' : 'មិនមានទំនិញត្រូវនឹងការស្វែងរកទេ'}
                  </p>
                ) : (
                  filteredMenuItems.map((i) => {
                    const isChecked = selectedMenuIds.includes(String(i.id));
                    return (
                      <div
                        key={i.id}
                        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-2.5 sm:p-3 border rounded-2xl transition-colors ${
                          isChecked ? 'border-[#0D4A3E] bg-[#E8F2EF]/40' : 'border-slate-200'
                        }`}
                      >
                        <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => toggleMenuSelection(i.id)}
                            aria-label="Select item"
                            className="text-slate-400 hover:text-[#0D4A3E] shrink-0 mt-0.5 sm:mt-0"
                          >
                            {isChecked ? (
                              <CheckSquare className="w-4 h-4 text-[#0D4A3E]" />
                            ) : (
                              <Square className="w-4 h-4" />
                            )}
                          </button>
                          <img
                            src={resolveAssetUrl(i.img, CAFE_ASSETS.icedLatte)}
                            alt={getMenuName(i, lang)}
                            onError={(e) => handleImgFallback(e, CAFE_ASSETS.icedLatte)}
                            className="w-11 h-11 rounded-xl object-cover bg-slate-100 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="font-bold text-xs text-slate-900 break-words leading-snug">
                              {getMenuName(i, lang)}{' '}
                              {i.nameEn && i.name && i.name !== i.nameEn && (
                                <span className="font-normal text-slate-400">
                                  ({isEn ? i.name : i.nameEn})
                                </span>
                              )}{' '}
                              {i.discount > 0 ? (
                                <span className="text-red-600 font-mono-num">(-{i.discount}%)</span>
                              ) : null}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5 break-words">
                              {i.type === 'food'
                                ? isEn
                                  ? '🍜 Food'
                                  : '🍜 អាហារ'
                                : isEn
                                  ? '☕ Drink'
                                  : '☕ ភេសជ្ជៈ'}{' '}
                              · {getMenuCategoryLabel(i.category, lang, i.categoryEn)} ·{' '}
                              <span className="font-bold font-mono-num text-[#0D4A3E]">
                                ${getDiscountedPrice(i).toFixed(2)}
                              </span>
                              {typeof i.stockQty === 'number' && (
                                <span
                                  className={`ml-1.5 inline-block px-1.5 py-0.2 rounded font-mono-num text-[10px] font-bold ${
                                    i.stockQty <= 0
                                      ? 'bg-red-100 text-red-700'
                                      : i.stockQty <= 5
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {isEn ? `Stock: ${i.stockQty}` : `ស្តុក: ${i.stockQty}`}
                                </span>
                              )}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                          <button
                            type="button"
                            title={isEn ? 'Toggle Featured' : 'ដាក់/ដក ណែនាំពិសេស'}
                            onClick={async () => {
                              const nextVal = !i.featured;
                              const res = await onUpdateMenu(
                                menuItems.map((x) => (x.id === i.id ? { ...x, featured: nextVal } : x))
                              );
                              notifyMenuSyncResult(
                                res,
                                nextVal
                                  ? isEn
                                    ? '★ Added to Featured'
                                    : '★ បានដាក់ជាមុខណែនាំពិសេស'
                                  : isEn
                                    ? 'Removed from Featured'
                                    : 'បានដកចេញពីមុខណែនាំពិសេស'
                              );
                            }}
                            className={`p-1.5 rounded-lg border ${
                              i.featured
                                ? 'bg-amber-50 border-amber-300 text-amber-500'
                                : 'bg-white border-slate-200 text-slate-300 hover:text-amber-400'
                            }`}
                          >
                            <Star className={`w-3.5 h-3.5 ${i.featured ? 'fill-amber-400' : ''}`} />
                          </button>
                          <button
                            type="button"
                            title={isEn ? 'Duplicate' : 'ចម្លង'}
                            onClick={() => handleDuplicateItem(i)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => startEditItem(i)}
                            className="px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-100 text-amber-800 whitespace-nowrap"
                          >
                            {isEn ? 'Edit' : 'កែប្រែ'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const nextAvail = !i.available;
                              const res = await onUpdateMenu(
                                menuItems.map((x) => (x.id === i.id ? { ...x, available: nextAvail } : x))
                              );
                              notifyMenuSyncResult(
                                res,
                                nextAvail
                                  ? isEn
                                    ? '✓ Marked In Stock'
                                    : '✓ បានប្តូរជា «មានក្នុងស្តុក»'
                                  : isEn
                                    ? 'Marked Sold Out'
                                    : 'បានប្តូរជា «អស់ស្តុក»'
                              );
                            }}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap ${
                              i.available ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'
                            }`}
                          >
                            {i.available ? (isEn ? 'In Stock' : 'មាន') : isEn ? 'Sold Out' : 'អស់'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (confirmDeleteMenuId === String(i.id)) {
                                await handleDeleteMenuItem(i);
                              } else {
                                setConfirmDeleteMenuId(String(i.id));
                              }
                            }}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                              confirmDeleteMenuId === String(i.id)
                                ? 'bg-red-600 text-white'
                                : 'bg-red-50 hover:bg-red-100 text-red-600'
                            }`}
                            title={isEn ? 'Remove item' : 'ដកទំនិញចេញ'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>
                              {confirmDeleteMenuId === String(i.id)
                                ? isEn
                                  ? 'Confirm?'
                                  : 'ច្បាស់ទេ?'
                                : isEn
                                  ? 'Remove'
                                  : 'ដកចេញ'}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </motion.div>
      )}

      {/* QR Tab */}
      {activeTab === 'qr' && (
        <motion.div
          key="tab-qr"
          initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={shouldReduceMotion ? undefined : { opacity: 0, y: -6 }}
          transition={{ duration: 0.2 }}
          className="space-y-4"
        >
          <div className="no-print bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <div>
                <h3 className="font-bold text-sm text-[#0D4A3E]">
                  {isEn ? 'Table Management & QR Stickers' : 'គ្រប់គ្រងចំនួនតុ & QR បិទតាមតុ'}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {isEn
                    ? 'Add or remove tables here — customers on normal website visits will see these tables immediately.'
                    : 'បន្ថែម ឬដកចំនួនតុនៅទីនេះ (១–១០០ តុ) ដើម្បីឱ្យភ្ញៀវរើសលេខតុ និងបង្កើត QR ភ្លាមៗ'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="bg-slate-900 text-white px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print QR</span>
              </button>
            </div>

            <div className="bg-[#F4F8F6] border border-[#0D4A3E]/15 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[#0D4A3E]">
                  {isEn ? 'Total Tables:' : 'ចំនួនតុសរុប៖'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={qrTableCount <= 1 || generatingQRs}
                    onClick={() => handleApplyTableCount(qrTableCount - 1)}
                    className="h-8 px-2.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40 text-xs font-bold text-slate-700 inline-flex items-center gap-1"
                  >
                    <Minus className="w-3.5 h-3.5" />
                    <span>{isEn ? '-1' : 'ដក ១'}</span>
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={qrTableCount}
                    onChange={(e) => setQrTableCount(Math.min(100, Math.max(1, Number(e.target.value) || 1)))}
                    className="w-16 text-center px-2 py-1.5 border border-slate-200 bg-white rounded-lg text-xs font-bold font-mono-num text-[#0D4A3E]"
                  />
                  <button
                    type="button"
                    disabled={qrTableCount >= 100 || generatingQRs}
                    onClick={() => handleApplyTableCount(qrTableCount + 1)}
                    className="h-8 px-3 rounded-lg bg-[#0D4A3E] hover:bg-[#09352C] disabled:opacity-40 text-xs font-bold text-white inline-flex items-center gap-1 shadow-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Add Table (+1)' : 'បន្ថែមតុ (+1)'}</span>
                  </button>
                </div>
              </div>
              <button
                type="button"
                disabled={generatingQRs}
                onClick={() => handleApplyTableCount(qrTableCount)}
                className="bg-amber-400 hover:bg-amber-500 disabled:opacity-60 text-slate-900 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors"
              >
                {generatingQRs
                  ? isEn
                    ? 'Saving & Generating...'
                    : 'កំពុងរក្សាទុក & បង្កើត...'
                  : isEn
                    ? 'Save Table Count & Regenerate QRs'
                    : '✓ រក្សាទុកចំនួនតុ & បង្កើត QR'}
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={qrBaseUrl}
                onChange={(e) => setQrBaseUrl(e.target.value)}
                placeholder="Website Link"
                className="px-3 py-2 border border-slate-200 rounded-xl text-xs"
              />
              <input
                type="text"
                value={qrWifiText}
                onChange={(e) => setQrWifiText(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-xl text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {Array.from({ length: Math.min(100, Math.max(1, qrTableCount)) }, (_, idx) => idx + 1).map((tNum) => (
              <motion.div
                key={tNum}
                layout={!shouldReduceMotion}
                initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.22 }}
                whileHover={shouldReduceMotion ? undefined : { y: -3 }}
                className="bg-white rounded-3xl border-2 border-[#0D4A3E] overflow-hidden shadow-sm flex flex-col items-center text-center"
              >
                <div className="w-full bg-[#0D4A3E] text-white py-3 px-4 flex items-center justify-center gap-2">
                  <img
                    src={resolveAssetUrl(shopSettings.logoImg, CAFE_ASSETS.logoEmblem)}
                    alt={shopSettings.brandTitle}
                    onError={(e) => handleImgFallback(e, CAFE_ASSETS.logoEmblem)}
                    className="w-8 h-8 rounded-full object-cover border border-amber-300"
                  />
                  <div className="text-left">
                    <p className="text-[10px] uppercase text-amber-300 font-bold">{shopSettings.brandTitle}</p>
                    <h4 className="text-sm font-bold">តុលេខ {tNum} · TABLE {tNum}</h4>
                  </div>
                </div>
                <div className="p-4 flex flex-col items-center">
                  {qrDataUrls[tNum] && (
                    <img
                      src={qrDataUrls[tNum]}
                      alt={`QR Table ${tNum}`}
                      className="w-36 h-36 p-2 bg-white border-2 border-[#E8F2EF] rounded-2xl mb-2"
                    />
                  )}
                  <p className="text-xs font-bold text-[#0D4A3E]">
                    {isEn ? 'SCAN TO ORDER' : 'ស្កេនដើម្បីកម្ម៉ង់'}
                  </p>
                  <p className="text-[11px] text-slate-500">{qrWifiText}</p>
                  <div className="no-print flex gap-2 mt-3">
                    <button
                      type="button"
                      onClick={() => downloadSticker(tNum)}
                      className="bg-[#E8F2EF] text-[#0D4A3E] px-3 py-1.5 rounded-xl text-xs font-bold"
                    >
                      Download PNG
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenTableView(tNum)}
                      className="bg-slate-100 text-slate-700 px-3 py-1.5 rounded-xl text-xs font-bold"
                    >
                      {isEn ? `Preview Table ${tNum}` : `បើកមើលតុ ${tNum}`}
                    </button>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </motion.div>
      )}

      {/* Members Tab */}
      {activeTab === 'members' && (
        <motion.div
          key="tab-members"
          initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={shouldReduceMotion ? undefined : { opacity: 0, y: -6 }}
          transition={{ duration: 0.2 }}
          className="bg-white p-4 rounded-2xl border border-slate-200"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="font-bold text-sm text-[#0D4A3E]">
              {isEn
                ? `Registered Members (${displayedMembers.length})`
                : `បញ្ជីភ្ញៀវចុះឈ្មោះផ្លូវការ (${displayedMembers.length})`}
            </h3>
            {displayedMembers.length > 0 && (
              <button
                type="button"
                onClick={handleExportMembersCsv}
                className="text-xs text-[#0D4A3E] bg-[#E8F2EF] hover:bg-[#d5ebe4] px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isEn ? 'Export Members CSV' : 'ទាញយកបញ្ជីសមាជិក CSV'}</span>
              </button>
            )}
          </div>
          {!displayedMembers.length ? (
            <p className="text-slate-400 text-sm text-center py-8">
              {isEn ? 'No registered members yet' : 'មិនទាន់មានសមាជិក'}
            </p>
          ) : (
            <div className="space-y-2">
              {displayedMembers.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 p-3 border border-slate-200 rounded-2xl"
                >
                  <div>
                    <p className="font-bold text-sm text-slate-900">
                      {m.name}{' '}
                      <span className="text-amber-600 text-xs font-mono-num">(★ {m.points || 0})</span>
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {m.phone || (isEn ? 'No phone' : 'គ្មានលេខ')} {m.phoneVerified ? '✓ Phone Verified' : ''} ·{' '}
                      {m.telegramUsername || m.tg || (m.telegramId ? `TG #${m.telegramId}` : isEn ? 'No Telegram' : 'គ្មាន Telegram')}{' '}
                      {m.telegramVerified ? '✓ TG Verified' : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="inline-flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-xl p-1">
                      <button
                        type="button"
                        disabled={adjustingMemberId === String(m.id) || (m.points || 0) <= 0}
                        onClick={() => handleAdjustMemberPoints(m.id, -1)}
                        className="w-6 h-6 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-700 font-bold text-xs flex items-center justify-center border border-slate-200"
                        title={isEn ? 'Remove 1 point' : 'ដក 1 ★'}
                      >
                        -1
                      </button>
                      <span className="text-[11px] font-mono-num font-bold px-1.5 text-amber-700">
                        {m.points || 0} ★
                      </span>
                      <button
                        type="button"
                        disabled={adjustingMemberId === String(m.id)}
                        onClick={() => handleAdjustMemberPoints(m.id, 1)}
                        className="w-6 h-6 rounded-lg bg-white hover:bg-emerald-50 disabled:opacity-40 text-[#0D4A3E] font-bold text-xs flex items-center justify-center border border-slate-200"
                        title={isEn ? 'Add 1 point' : 'ថែម 1 ★'}
                      >
                        +1
                      </button>
                    </div>
                    {(m.telegramUsername || m.tg) && (
                      <a
                        href={`https://t.me/${encodeURIComponent((m.telegramUsername || m.tg || '').replace('@', ''))}`}
                        target="_blank"
                        rel="noreferrer"
                        className="bg-sky-600 text-white px-3 py-1.5 rounded-xl text-xs font-bold"
                      >
                        {isEn ? 'Chat Telegram' : 'ឆាត Telegram'}
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </motion.div>
      )}

      {/* Settings Tab */}
      {activeTab === 'settings' && (
        <motion.div
          key="tab-settings"
          initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={shouldReduceMotion ? undefined : { opacity: 0, y: -6 }}
          transition={{ duration: 0.2 }}
          className="max-w-6xl space-y-4"
        >
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
            <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
            <h3 className="font-bold text-sm text-[#0D4A3E] border-b border-slate-100 pb-2">
              {isEn ? '1. Shop Name, Branding & Images' : '១. ប្តូរឈ្មោះហាង និង រូបភាពហាង'}
            </h3>
            <div className="grid sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={draft.brandTitle}
                onChange={(e) => setDraft({ ...draft, brandTitle: e.target.value })}
                placeholder={isEn ? 'Shop Name' : 'ឈ្មោះហាង'}
                className="px-3 py-2 border border-slate-200 rounded-xl text-xs font-bold"
              />
              <input
                type="text"
                value={draft.shopName}
                onChange={(e) => setDraft({ ...draft, shopName: e.target.value })}
                placeholder={isEn ? 'Welcome Tagline' : 'ពាក្យស្វាគមន៍'}
                className="px-3 py-2 border border-slate-200 rounded-xl text-xs"
              />
            </div>

            <div className="flex items-center gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
              <img
                src={resolveAssetUrl(draft.logoImg, CAFE_ASSETS.logoEmblem)}
                alt="Logo"
                onError={(e) => handleImgFallback(e, CAFE_ASSETS.logoEmblem)}
                className="w-14 h-14 rounded-full object-cover border shrink-0 bg-white"
              />
              <div className="flex-1 space-y-1.5">
                <label className="text-xs font-bold block">{isEn ? 'Shop Logo' : 'Logo ហាង'}</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.currentTarget.value = '';
                    if (f)
                      compressImageFile(
                        f,
                        250,
                        (b) => {
                          setDraft((p) => ({ ...p, logoImg: b }));
                          onToast(
                            isEn
                              ? '✓ New logo ready! Click Save Settings below.'
                              : '✓ បានដាក់ Logo ថ្មី! សូមចុច «រក្សាទុក» ខាងក្រោម'
                          );
                        },
                        onToast
                      );
                  }}
                  className="text-xs w-full"
                />
              </div>
            </div>

            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2">
              <label className="text-xs font-bold block">
                {isEn ? 'Shop Banner Image' : 'រូបផ្ទាំងមុខហាង (Banner)'}
              </label>
              <img
                src={resolveAssetUrl(draft.bannerImg, CAFE_ASSETS.heroBanner)}
                alt="Banner"
                onError={(e) => handleImgFallback(e, CAFE_ASSETS.heroBanner)}
                className="w-full h-24 rounded-xl object-cover border bg-white"
              />
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.currentTarget.value = '';
                  if (f)
                    compressImageFile(
                      f,
                      650,
                      (b) => {
                        setDraft((p) => ({ ...p, bannerImg: b }));
                        onToast(
                          isEn
                            ? '✓ New banner ready! Click Save Settings below.'
                            : '✓ បានដាក់ Banner ថ្មី! សូមចុច «រក្សាទុក» ខាងក្រោម'
                        );
                      },
                      onToast
                    );
                }}
                className="text-xs w-full"
              />
            </div>

            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2.5">
              <label className="text-xs font-bold text-[#0D4A3E] flex items-center gap-1.5">
                <Share2 className="w-3.5 h-3.5" />
                <span>
                  {isEn ? 'Social Media Links (Shown on storefront)' : 'លីងបណ្តាញសង្គមហាង (បង្ហាញលើវេបសាយ)'}
                </span>
              </label>
              <div className="grid sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={draft.facebookUrl || ''}
                  onChange={(e) => setDraft({ ...draft, facebookUrl: e.target.value })}
                  placeholder="Facebook (https://facebook.com/...)"
                  className="px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white min-w-0 w-full"
                />
                <input
                  type="text"
                  value={draft.tiktokUrl || ''}
                  onChange={(e) => setDraft({ ...draft, tiktokUrl: e.target.value })}
                  placeholder="TikTok (https://tiktok.com/@...)"
                  className="px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white"
                />
                <input
                  type="text"
                  value={draft.instagramUrl || ''}
                  onChange={(e) => setDraft({ ...draft, instagramUrl: e.target.value })}
                  placeholder="Instagram (https://instagram.com/...)"
                  className="px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white"
                />
                <input
                  type="text"
                  value={draft.tgUsername || ''}
                  onChange={(e) => setDraft({ ...draft, tgUsername: e.target.value })}
                  placeholder="Telegram (@channel or https://t.me/...)"
                  className="px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white"
                />
                <input
                  type="text"
                  value={draft.youtubeUrl || ''}
                  onChange={(e) => setDraft({ ...draft, youtubeUrl: e.target.value })}
                  placeholder="YouTube (https://youtube.com/@...)"
                  className="px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white"
                />
                <input
                  type="tel"
                  value={draft.phoneHotline || ''}
                  onChange={(e) => setDraft({ ...draft, phoneHotline: e.target.value })}
                  placeholder={isEn ? 'Shop Hotline (e.g. 012 345 678)' : 'លេខទូរស័ព្ទហាង (ឧ. 012 345 678)'}
                  className="px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white font-mono-num"
                />
              </div>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
            <h3 className="font-bold text-sm text-[#0D4A3E] border-b border-slate-100 pb-2">
              {isEn ? '2. Dynamic KHQR & Promo Code' : '២. KHQR ស្វ័យប្រវត្តិ (Dynamic Amount) & កូដ Promo'}
            </h3>

            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-3">
              <div className="flex flex-col sm:flex-row gap-3 items-start">
                <div className="w-28 shrink-0 text-center space-y-1 mx-auto sm:mx-0">
                  {khqrPreviewUrl ? (
                    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
                      <div className="bg-[#E1232E] text-white text-[9px] font-bold py-0.5">
                        KHQR · $1.50
                      </div>
                      <img src={khqrPreviewUrl} alt="Dynamic KHQR Preview" className="w-24 h-24 mx-auto p-1" />
                    </div>
                  ) : draft.khqrImg ? (
                    <img
                      src={draft.khqrImg}
                      alt="Static KHQR"
                      className="w-24 h-24 rounded-xl object-contain border bg-white mx-auto"
                    />
                  ) : (
                    <div className="w-24 h-24 rounded-xl border bg-white flex items-center justify-center text-[10px] text-slate-400 mx-auto px-2">
                      Dynamic KHQR
                    </div>
                  )}
                  <p className="text-[10px] font-bold text-[#0D4A3E]">
                    {sampleDynamicKhqr.isOfficialEmv
                      ? isEn
                        ? '✓ Dynamic Ready'
                        : '✓ Dynamic ស្វ័យប្រវត្តិ'
                      : isEn
                        ? 'Static / Not set'
                        : 'Static / មិនទាន់កំណត់'}
                  </p>
                </div>

                <div className="flex-1 w-full space-y-2">
                  <div>
                    <label className="text-[11px] font-bold text-slate-700 block mb-1">
                      {isEn
                        ? 'Option 1 (Easiest): Upload Bank KHQR Image (ABA / ACLEDA / Bakong)'
                        : 'វិធីទី ១ (ងាយបំផុត)៖ Upload រូប KHQR ធនាគារអ្នក (ABA / ACLEDA / Bakong)'}
                    </label>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={decodingKhqr}
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.currentTarget.value = '';
                        if (!f || decodingKhqr) return;
                        setDecodingKhqr(true);
                        try {
                          const decoded = await decodeKhqrFromImageFile(f);
                          if (decoded && isValidEmvKhqr(decoded)) {
                            const info = extractKhqrSummary(decoded);
                            setDraft((prev) => ({
                              ...prev,
                              khqrPayload: decoded,
                              khqrBakongId: info.bakongId || prev.khqrBakongId || '',
                              khqrMerchantName: info.merchantName || prev.khqrMerchantName || prev.brandTitle,
                              khqrCurrency: info.currency || prev.khqrCurrency || 'USD',
                            }));
                            onToast(
                              isEn
                                ? '✓ Decoded official KHQR — Dynamic Amount enabled!'
                                : '✓ ទាញយកកូដ KHQR ផ្លូវការស្វ័យប្រវត្តិ — បើក Dynamic Amount ជោគជ័យ!'
                            );
                          } else {
                            onToast(
                              isEn
                                ? 'Could not read QR automatically. Enter Bakong ID or paste 000201... below.'
                                : 'រូបនេះស្កេនកូដមិនច្បាស់! សូមបញ្ចូល Bakong ID ឬ Paste កូដ 000201... ខាងក្រោម'
                            );
                          }
                          compressImageFile(
                            f,
                            320,
                            (b) => setDraft((prev) => ({ ...prev, khqrImg: b })),
                            onToast
                          );
                        } finally {
                          setDecodingKhqr(false);
                        }
                      }}
                      className="text-xs w-full"
                    />
                    {decodingKhqr && (
                      <p className="text-[11px] font-bold text-amber-700 mt-1">
                        ⏳ {isEn ? 'Scanning KHQR payload...' : 'កំពុងស្កេនកូដ KHQR ពីរូបភាព...'}
                      </p>
                    )}
                  </div>

                  <div className="grid sm:grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-600 block mb-0.5">
                        {isEn ? 'Option 2: Bakong ID' : 'វិធីទី ២៖ Bakong ID (ឧ. shop@aba / 012xxx@bkrt)'}
                      </label>
                      <input
                        type="text"
                        value={draft.khqrBakongId || ''}
                        onChange={(e) => {
                          const val = e.target.value.trim();
                          setDraft((prev) => ({ ...prev, khqrBakongId: val }));
                        }}
                        placeholder="username@aba"
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-mono-num bg-white"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-600 block mb-0.5">
                        {isEn ? 'Merchant Name (ASCII)' : 'ឈ្មោះហាងលើ KHQR (អក្សរអង់គ្លេស)'}
                      </label>
                      <input
                        type="text"
                        maxLength={25}
                        value={draft.khqrMerchantName || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft((prev) => ({ ...prev, khqrMerchantName: val }));
                        }}
                        placeholder="SUAN COFFEE"
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                      />
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-3 gap-2">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-600 block mb-0.5">
                        {isEn ? 'KHQR Currency' : 'រូបិយប័ណ្ណ KHQR'}
                      </label>
                      <select
                        value={draft.khqrCurrency || 'USD'}
                        onChange={(e) => {
                          const val = e.target.value === 'KHR' ? 'KHR' : 'USD';
                          setDraft((prev) => ({ ...prev, khqrCurrency: val }));
                        }}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-bold bg-white"
                      >
                        <option value="USD">USD ($)</option>
                        <option value="KHR">KHR (៛)</option>
                      </select>
                    </div>
                    {draft.khqrCurrency === 'KHR' && (
                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 block mb-0.5">
                          {isEn ? 'Rate 1$ = (KHR)' : 'អត្រាប្តូរ 1$ = (៛)'}
                        </label>
                        <input
                          type="number"
                          min={3500}
                          step={50}
                          value={draft.khqrKhrRate || 4100}
                          onChange={(e) => {
                            const val = Number(e.target.value) || 4100;
                            setDraft((prev) => ({ ...prev, khqrKhrRate: val }));
                          }}
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-mono-num bg-white"
                        />
                      </div>
                    )}
                    <div className={draft.khqrCurrency === 'KHR' ? '' : 'sm:col-span-2'}>
                      <label className="text-[11px] font-semibold text-slate-600 block mb-0.5">
                        {isEn ? 'Bank Display Note' : 'ព័ត៌មានធនាគារបន្ថែម (បង្ហាញលើវិក្កយបត្រ)'}
                      </label>
                      <input
                        type="text"
                        value={draft.bankInfo}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft((prev) => ({ ...prev, bankInfo: val }));
                        }}
                        placeholder="ABA: SUAN COFFEE (001 234 567)"
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-bold bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <label className="text-[11px] font-semibold text-slate-600 block">
                        {isEn ? 'Raw KHQR Payload (000201...)' : 'កូដ KHQR ដើម (000201...)'}
                      </label>
                      {Boolean(draft.khqrPayload) && !isValidEmvKhqr(draft.khqrPayload || '') && (
                        <button
                          type="button"
                          onClick={() => setDraft((prev) => ({ ...prev, khqrPayload: '' }))}
                          className="text-[10px] font-bold text-amber-700 hover:text-amber-900 underline"
                        >
                          {isEn ? 'Clear invalid payload' : 'សម្អាតកូដខុស'}
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      value={draft.khqrPayload || ''}
                      onChange={(e) => {
                        const val = e.target.value.trim();
                        setDraft((prev) => ({ ...prev, khqrPayload: val }));
                      }}
                      placeholder="000201010211..."
                      className={`w-full px-2.5 py-1.5 border rounded-lg text-[11px] font-mono-num bg-white ${
                        draft.khqrPayload && !isValidEmvKhqr(draft.khqrPayload)
                          ? 'border-amber-300 bg-amber-50/40'
                          : 'border-slate-200'
                      }`}
                    />
                    {draft.khqrPayload && !isValidEmvKhqr(draft.khqrPayload) && (
                      <p className="text-[10px] font-semibold text-amber-700 mt-0.5">
                        {isEn
                          ? 'Invalid raw KHQR string (must start with 000201... and pass CRC). Upload a KHQR image above or clear this field to use Bakong ID.'
                          : 'កូដ KHQR ដើមនេះមិនត្រឹមត្រូវទេ (ត្រូវផ្តើមដោយ 000201...) — សូមចុច «សម្អាតកូដខុស» ឬ Upload រូប KHQR ខាងលើ។'}
                      </p>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-200/80 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-[11px] font-bold text-[#0D4A3E]">
                        {isEn
                          ? 'Bakong Open API Token (Auto Verify Paid Amount via MD5)'
                          : 'Bakong Open API Token (ផ្ទៀងផ្ទាត់ប្រាក់ចូល & ចំនួនទឹកប្រាក់ Auto តាម MD5)'}
                      </label>
                      {secrets.bakongToken && (
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg">
                          ✓ {isEn ? 'Token entered' : 'បានបញ្ចូល Token'}
                        </span>
                      )}
                    </div>
                    <div className="flex gap-1.5 items-center">
                      <div className="relative flex-1 min-w-0">
                        <input
                          type={showBakongToken ? 'text' : 'password'}
                          autoComplete="off"
                          value={secrets.bakongToken || ''}
                          onChange={(e) => {
                            const val = e.target.value.replace(/\s+/g, '');
                            setSecrets((prev) => ({ ...prev, bakongToken: val }));
                            if (bakongTestResult) setBakongTestResult(null);
                          }}
                          placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                          className="w-full pl-2.5 pr-9 py-1.5 border border-emerald-200 rounded-lg text-base sm:text-xs font-mono-num bg-white focus:outline-none focus:border-[#0D4A3E]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowBakongToken((v) => !v)}
                          aria-label={showBakongToken ? 'Hide token' : 'Show token'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                        >
                          {showBakongToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={testingBakong}
                        onClick={handleTestBakong}
                        className="px-3 py-1.5 bg-[#0D4A3E] hover:bg-[#09352C] disabled:opacity-60 text-white font-bold rounded-lg text-xs inline-flex items-center gap-1.5 shrink-0"
                      >
                        {testingBakong ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ShieldCheck className="w-3.5 h-3.5 text-amber-300" />
                        )}
                        <span>{isEn ? 'Test Bakong API' : 'តេស្ត Bakong API'}</span>
                      </button>
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-slate-600 block mb-0.5">
                        {isEn
                          ? 'Optional Cambodia Bakong Relay / Proxy URL (only if your host IP is geo-blocked)'
                          : 'Bakong Relay / Proxy URL (ជម្រើសបន្ថែម — ដាក់បើ Server IP ក្រៅកម្ពុជាត្រូវ CloudFront បិទ 403)'}
                      </label>
                      <input
                        type="url"
                        autoComplete="off"
                        value={secrets.bakongProxyUrl || ''}
                        onChange={(e) => {
                          setSecrets((prev) => ({ ...prev, bakongProxyUrl: e.target.value.trim() }));
                          if (bakongTestResult) setBakongTestResult(null);
                        }}
                        placeholder="https://bakong-relay.yourdomain.com"
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-mono-num bg-white"
                      />
                    </div>
                    {bakongTestResult && (
                      <div
                        className={`text-xs font-semibold px-3 py-2 rounded-lg border leading-relaxed ${
                          bakongTestResult.geoBlocked
                            ? 'bg-amber-50 border-amber-200 text-amber-900'
                            : bakongTestResult.ok
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : 'bg-red-50 border-red-200 text-red-700'
                        }`}
                      >
                        {bakongTestResult.message}
                      </div>
                    )}
                    <p className="text-[10px] text-slate-500 leading-relaxed">
                      {isEn
                        ? 'Stored safely on server only. Spaces/line-breaks are auto-cleaned when pasting. Checks Bakong NBC transaction MD5 + exact amount automatically every 2.5s.'
                        : 'រក្សាទុកសុវត្ថិភាពលើ Server តែប៉ុណ្ណោះ (ដកចន្លោះ/បន្ទាត់ខូចស្វ័យប្រវត្តិពេល Paste)។ ប្រព័ន្ធនឹងឆែកប្រតិបត្តិការ Bakong NBC & ចំនួនប្រាក់ពិតស្វ័យប្រវត្តិរៀងរាល់ 2.5 វិនាទី។'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
              <div>
                <label className="text-xs font-bold block">{isEn ? 'Promo Code' : 'លេខកូដ Promo'}</label>
                <input
                  type="text"
                  value={draft.promoCode}
                  onChange={(e) => setDraft({ ...draft, promoCode: e.target.value.toUpperCase() })}
                  className="w-full mt-1 px-3 py-1.5 border border-slate-200 rounded-xl text-xs uppercase font-bold"
                />
              </div>
              <div>
                <label className="text-xs font-bold block">{isEn ? 'Discount (%)' : 'បញ្ចុះតម្លៃ (%)'}</label>
                <input
                  type="number"
                  min={0}
                  max={90}
                  value={draft.promoPercent}
                  onChange={(e) => setDraft({ ...draft, promoPercent: Number(e.target.value) || 0 })}
                  className="w-full mt-1 px-3 py-1.5 border border-slate-200 rounded-xl text-xs font-bold"
                />
              </div>
            </div>

            {/* Loyalty Points Program Settings */}
            <div className="bg-[#F4F8F6] border border-[#0D4A3E]/15 p-3 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0D4A3E] flex items-center gap-1.5">
                  <Gift className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>
                    {isEn
                      ? 'Member Loyalty Points (Buy N, Get Reward)'
                      : 'ប្រព័ន្ធសន្សំពិន្ទុសមាជិក (ទិញគ្រប់កែវ ប្តូរកាហ្វេហ្វ្រី)'}
                  </span>
                </span>
                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.loyaltyEnabled !== false}
                    onChange={(e) => setDraft({ ...draft, loyaltyEnabled: e.target.checked })}
                    className="rounded text-[#0D4A3E]"
                  />
                  <span>{draft.loyaltyEnabled !== false ? (isEn ? 'Active' : 'បើកដំណើរការ') : (isEn ? 'Off' : 'បិទ')}</span>
                </label>
              </div>
              {draft.loyaltyEnabled !== false && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block">
                      {isEn ? 'Points Required (★)' : 'ចំនួនពិន្ទុត្រូវការ (★)'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={draft.loyaltyRewardPoints ?? 10}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          loyaltyRewardPoints: Math.min(100, Math.max(1, Number(e.target.value) || 10)),
                        })
                      }
                      className="w-full mt-1 px-2.5 py-1.5 border border-slate-200 bg-white rounded-xl text-xs font-bold font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block">
                      {isEn ? 'Reward Discount ($)' : 'ទឹកប្រាក់ប្តូររង្វាន់ ($)'}
                    </label>
                    <input
                      type="number"
                      step="0.25"
                      min={0.25}
                      max={50}
                      value={draft.loyaltyRewardAmountUsd ?? 2.5}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          loyaltyRewardAmountUsd: Math.min(50, Math.max(0.25, Number(e.target.value) || 2.5)),
                        })
                      }
                      className="w-full mt-1 px-2.5 py-1.5 border border-slate-200 bg-white rounded-xl text-xs font-bold font-mono-num"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
            </div>

            <div className="space-y-4">

          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
            <h3 className="font-bold text-sm text-[#0D4A3E] border-b border-slate-100 pb-2">
              {isEn ? '3. Shop Location, Tables & Delivery Fees' : '៣. ទីតាំងហាង, ចំនួនតុ & តម្លៃដឹកជញ្ជូន'}
            </h3>
            <div className="bg-[#F4F8F6] border border-[#0D4A3E]/15 p-3 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0D4A3E] flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    {isEn
                      ? 'Auto Open & Close Schedule (Cambodia Time)'
                      : 'ម៉ោងបើក-បិទហាងស្វ័យប្រវត្តិ (ម៉ោងកម្ពុជា UTC+7)'}
                  </span>
                </span>
                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(draft.autoScheduleEnabled)}
                    onChange={(e) => setDraft({ ...draft, autoScheduleEnabled: e.target.checked })}
                    className="rounded text-[#0D4A3E]"
                  />
                  <span>{draft.autoScheduleEnabled ? (isEn ? 'Enabled' : 'បើកស្វ័យប្រវត្តិ') : (isEn ? 'Manual' : 'បើក-បិទដោយដៃ')}</span>
                </label>
              </div>
              {draft.autoScheduleEnabled && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-600 block">
                        {isEn ? 'Open Time' : 'ម៉ោងបើកលក់'}
                      </label>
                      <input
                        type="time"
                        value={draft.openTime || '07:00'}
                        onChange={(e) => setDraft({ ...draft, openTime: e.target.value || '07:00' })}
                        className="w-full mt-1 px-2.5 py-1.5 border border-slate-200 bg-white rounded-xl text-xs font-bold font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-600 block">
                        {isEn ? 'Close Time' : 'ម៉ោងបិទហាង'}
                      </label>
                      <input
                        type="time"
                        value={draft.closeTime || '20:30'}
                        onChange={(e) => setDraft({ ...draft, closeTime: e.target.value || '20:30' })}
                        className="w-full mt-1 px-2.5 py-1.5 border border-slate-200 bg-white rounded-xl text-xs font-bold font-mono-num"
                      />
                    </div>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold text-slate-600 mb-1">
                      {isEn ? 'Weekly Days Off (tap to close all day):' : 'ថ្ងៃឈប់សម្រាកប្រចាំសប្តាហ៍ (ចុចបើសិនជាបិទពេញមួយថ្ងៃ)៖'}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {(isEn
                        ? [
                            [0, 'Sun'],
                            [1, 'Mon'],
                            [2, 'Tue'],
                            [3, 'Wed'],
                            [4, 'Thu'],
                            [5, 'Fri'],
                            [6, 'Sat'],
                          ]
                        : [
                            [0, 'អាទិត្យ'],
                            [1, 'ច័ន្ទ'],
                            [2, 'អង្គារ'],
                            [3, 'ពុធ'],
                            [4, 'ព្រហ'],
                            [5, 'សុក្រ'],
                            [6, 'សៅរ៍'],
                          ]
                      ).map(([dIdx, dLabel]) => {
                        const dayNum = Number(dIdx);
                        const closedList = Array.isArray(draft.closedDays) ? draft.closedDays : [];
                        const isClosedDay = closedList.includes(dayNum);
                        return (
                          <button
                            key={dayNum}
                            type="button"
                            onClick={() => {
                              const next = isClosedDay
                                ? closedList.filter((x) => x !== dayNum)
                                : [...closedList, dayNum];
                              setDraft({ ...draft, closedDays: next });
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                              isClosedDay
                                ? 'bg-red-600 text-white border-red-600'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {dLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="bg-[#F4F8F6] border border-[#0D4A3E]/15 p-3 rounded-xl flex items-center justify-between gap-2">
              <div>
                <label className="text-xs font-bold text-[#0D4A3E] block">
                  {isEn ? 'Total Shop Tables (1–100)' : 'ចំនួនតុក្នុងហាង (1–100)'}
                </label>
                <p className="text-[11px] text-slate-500">
                  {isEn ? 'Used for customer table selection & Table QR stickers' : 'សម្រាប់ភ្ញៀវរើសលេខតុ និងផ្ទាំងបង្កើត QR'}
                </p>
              </div>
              <input
                type="number"
                min={1}
                max={100}
                value={draft.tableCount ?? 10}
                onChange={(e) =>
                  setDraft({ ...draft, tableCount: Math.min(100, Math.max(1, Number(e.target.value) || 1)) })
                }
                className="w-20 text-center px-2.5 py-1.5 border border-slate-200 bg-white rounded-xl text-xs font-bold font-mono-num text-[#0D4A3E]"
              />
            </div>
            <select
              value={draft.deliveryMode}
              onChange={(e) => setDraft({ ...draft, deliveryMode: e.target.value as DeliveryMode })}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white font-bold"
            >
              <option value="distance">
                {isEn
                  ? 'By Map Distance ($ Base + $/km)'
                  : 'គិតតាមចម្ងាយផែនទី ($ ចាប់ផ្តើម + $/km)'}
              </option>
              <option value="flat">
                {isEn ? 'Flat Rate Everywhere' : 'តម្លៃថេរគ្រប់ទីតាំង (Flat Rate)'}
              </option>
              <option value="free">{isEn ? 'Free Delivery All Orders' : 'ដឹកជញ្ជូនហ្វ្រីទាំងអស់'}</option>
            </select>
            {draft.deliveryMode !== 'free' && (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[11px] font-bold block">
                    {draft.deliveryMode === 'flat'
                      ? isEn
                        ? 'Flat Fee ($)'
                        : 'តម្លៃថេរ ($)'
                      : isEn
                        ? 'Base ($)'
                        : 'ចាប់ផ្តើម ($)'}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={draft.baseFee}
                    onChange={(e) => setDraft({ ...draft, baseFee: Number(e.target.value) || 0 })}
                    className="w-full mt-1 px-2 py-1.5 border border-slate-200 rounded-xl text-xs"
                  />
                </div>
                {draft.deliveryMode === 'distance' && (
                  <div>
                    <label className="text-[11px] font-bold block">
                      {isEn ? 'Per km ($)' : 'បន្ថែម ($/km)'}
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={draft.deliveryRatePerKm}
                      onChange={(e) =>
                        setDraft({ ...draft, deliveryRatePerKm: Number(e.target.value) || 0 })
                      }
                      className="w-full mt-1 px-2 py-1.5 border border-slate-200 rounded-xl text-xs"
                    />
                  </div>
                )}
                <div>
                  <label className="text-[11px] font-bold block">
                    {isEn ? 'Free Over ($)' : 'ហ្វ្រីលើស ($)'}
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={draft.freeDeliveryOver}
                    onChange={(e) => setDraft({ ...draft, freeDeliveryOver: Number(e.target.value) || 0 })}
                    className="w-full mt-1 px-2 py-1.5 border border-slate-200 rounded-xl text-xs"
                  />
                </div>
              </div>
            )}
            <div className="bg-[#E8F2EF] text-[#0D4A3E] px-3 py-2 rounded-xl text-xs font-bold">
              {deliveryPreview}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenShopMapPicker}
                className="text-xs bg-[#0D4A3E] text-white font-bold px-3 py-1.5 rounded-lg"
              >
                📍 {isEn ? 'Pick Shop Location on Map' : 'រើសទីតាំងហាងលើ Map'}
              </button>
              <button
                type="button"
                onClick={() => setDraft({ ...draft, lat: 11.5564, lng: 104.9282 })}
                className="text-xs bg-slate-100 px-2.5 py-1.5 rounded-lg"
              >
                {isEn ? 'Phnom Penh' : 'ភ្នំពេញ'}
              </button>
              <button
                type="button"
                onClick={() => setDraft({ ...draft, lat: 13.3633, lng: 103.8564 })}
                className="text-xs bg-slate-100 px-2.5 py-1.5 rounded-lg"
              >
                {isEn ? 'Siem Reap' : 'សៀមរាប'}
              </button>
              <span className="text-[11px] text-slate-500 font-mono-num">
                ({Number(draft.lat).toFixed(5)}, {Number(draft.lng).toFixed(5)})
              </span>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
            <h3 className="font-bold text-sm text-[#0D4A3E] border-b border-slate-100 pb-2">
              {isEn
                ? '4. Telegram Bot, Phone OTP API & Owner PIN'
                : '៤. ការតភ្ជាប់ Telegram Bot, Phone OTP API & PIN (រក្សាទុកសុវត្ថិភាពលើ Server)'}
            </h3>

            <div className="bg-sky-50 p-3.5 rounded-xl border border-sky-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-900">
                  {isEn
                    ? 'Official Telegram Bot (Free · Login, Phone Share Verification & Order Alerts)'
                    : 'Telegram Bot ផ្លូវការ (Free ១០០% · ចូលគណនី, ផ្ទៀងផ្ទាត់លេខទូរស័ព្ទ & Order Alerts)'}
                </p>
                <span className="text-[11px] font-bold text-[#0D4A3E]">
                  {secrets.botToken && draft.botUsername
                    ? isEn
                      ? `✅ @${draft.botUsername} active`
                      : `✅ ភ្ជាប់ @${draft.botUsername} រួចរាល់`
                    : isEn
                    ? '⚪ Bot Token needed'
                    : '⚪ មិនទាន់ភ្ជាប់ Bot'}
                </span>
              </div>
              <div className="grid sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={draft.botUsername}
                  onChange={(e) => setDraft({ ...draft, botUsername: e.target.value.replace('@', '') })}
                  placeholder="Bot Username (auto on Test)"
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                />
                <input
                  type="password"
                  value={secrets.botToken}
                  onChange={(e) => {
                    setSecrets({ ...secrets, botToken: e.target.value });
                    if (tgTestResult) setTgTestResult(null);
                  }}
                  placeholder="Bot Token (@BotFather)"
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                />
                <input
                  type="text"
                  value={secrets.chatId}
                  onChange={(e) => setSecrets({ ...secrets, chatId: e.target.value })}
                  placeholder="Group Chat ID (optional)"
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={testingTelegram}
                  onClick={handleTestTelegram}
                  className="px-3 py-1.5 bg-[#0088cc] hover:bg-[#0073ad] text-white font-bold rounded-lg text-xs inline-flex items-center gap-1.5 transition disabled:opacity-60"
                >
                  {testingTelegram ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isEn ? 'Test Bot & Auto-Detect @Username' : 'តេស្ត Bot & ទាញយក @Username អូតូ'}
                  </span>
                </button>
                {secrets.botToken && draft.botUsername && (
                  <a
                    href={`https://t.me/${draft.botUsername.replace(/^@+/, '')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 bg-white hover:bg-sky-100 border border-sky-300 text-[#0073ad] font-bold rounded-lg text-xs inline-flex items-center gap-1.5 transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>
                      {isEn
                        ? `Open @${draft.botUsername.replace(/^@+/, '')}`
                        : `បើកតេស្ត @${draft.botUsername.replace(/^@+/, '')}`}
                    </span>
                  </a>
                )}
                <span className="text-[11px] text-slate-600">
                  {isEn
                    ? 'Create free bot in @BotFather → paste token → click Test → Save.'
                    : 'បង្កើត Bot ហ្វ្រីនៅ @BotFather → បិទភ្ជាប់ Token → ចុចតេស្ត → ចុចរក្សាទុក'}
                </span>
              </div>
              {tgTestResult && (
                <div
                  className={`text-xs font-semibold px-3 py-2 rounded-lg border ${
                    tgTestResult.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-700'
                  }`}
                >
                  {tgTestResult.message}
                </div>
              )}
              <input
                type="text"
                value={draft.tgUsername}
                onChange={(e) => setDraft({ ...draft, tgUsername: e.target.value.replace('@', '') })}
                placeholder={
                  isEn
                    ? 'Shop Telegram Username for Order Receipts (no @)'
                    : 'Telegram Username ហាងសម្រាប់ភ្ជាប់វិក្កយបត្រ (អត់ @)'
                }
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
              />
            </div>

            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2.5">
              <p className="text-xs font-bold text-slate-900">
                {isEn
                  ? 'Optional: 6-Digit Phone OTP APIs (Leave empty if using Free Telegram Bot Share Contact above)'
                  : 'ជម្រើសបន្ថែម៖ សេវាផ្ញើលេខកូដ OTP ៦ ខ្ទង់ (មិនបាច់បំពេញទេ បើប្រើការ Share លេខតាម Bot Free ខាងលើ)'}
              </p>
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                  {isEn
                    ? 'Telegram Gateway API Token (sends 6-digit OTP directly into user Telegram app)'
                    : 'Telegram Gateway API Token (ផ្ញើលេខកូដ ៦ ខ្ទង់ចូលប្រអប់សារ Telegram ផ្លូវការតាមលេខទូរស័ព្ទ)'}
                </label>
                <input
                  type="password"
                  value={secrets.telegramGatewayToken}
                  onChange={(e) => setSecrets({ ...secrets, telegramGatewayToken: e.target.value })}
                  placeholder="Telegram Gateway Token (gateway.telegram.org)"
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                />
              </div>

              <div className="pt-1 border-t border-slate-200">
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">Twilio SMS API</label>
                <div className="grid sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={secrets.twilioAccountSid}
                    onChange={(e) => setSecrets({ ...secrets, twilioAccountSid: e.target.value })}
                    placeholder="Account SID"
                    className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                  />
                  <input
                    type="password"
                    value={secrets.twilioAuthToken}
                    onChange={(e) => setSecrets({ ...secrets, twilioAuthToken: e.target.value })}
                    placeholder="Auth Token"
                    className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                  />
                  <input
                    type="text"
                    value={secrets.twilioFromNumber}
                    onChange={(e) => setSecrets({ ...secrets, twilioFromNumber: e.target.value })}
                    placeholder="From (+1...)"
                    className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                  />
                </div>
              </div>

              <div className="pt-1 border-t border-slate-200">
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                  Custom SMS Gateway Webhook
                </label>
                <div className="grid sm:grid-cols-2 gap-2">
                  <input
                    type="url"
                    value={secrets.smsWebhookUrl}
                    onChange={(e) => setSecrets({ ...secrets, smsWebhookUrl: e.target.value })}
                    placeholder="https://your-sms-provider.com/send"
                    className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                  />
                  <input
                    type="password"
                    value={secrets.smsWebhookApiKey}
                    onChange={(e) => setSecrets({ ...secrets, smsWebhookApiKey: e.target.value })}
                    placeholder="API Key / Bearer Token"
                    className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                  />
                </div>
              </div>
            </div>

            <input
              type="url"
              value={draft.firebaseUrl}
              onChange={(e) => setDraft({ ...draft, firebaseUrl: e.target.value })}
              placeholder={isEn ? 'Firebase Realtime DB URL (optional)' : 'Firebase Realtime DB URL (ស្រេចចិត្ត)'}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
            />
            {getFirebaseBase(draft.firebaseUrl) && (
              <p className="text-[11px] text-emerald-700 font-semibold">
                ✓ {isEn ? 'Firebase URL configured' : 'Firebase URL ត្រូវបានកំណត់'}
              </p>
            )}

            <div>
              <label className="text-xs font-bold block mb-1">
                {isEn ? 'New Owner PIN' : 'លេខកូដ PIN ម្ចាស់ហាងថ្មី'}
              </label>
              <input
                type="password"
                maxLength={8}
                value={secrets.adminPin}
                onChange={(e) => setSecrets({ ...secrets, adminPin: e.target.value })}
                placeholder="PIN (1234)"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-bold font-mono-num"
              />
            </div>
          </div>
            </div>
          </div>

          <div className="sticky bottom-20 lg:bottom-3 z-20 pt-2">
            <button
              type="button"
              disabled={savingSettings}
              onClick={handleSaveAllSettings}
              className="w-full min-h-[48px] bg-[#0D4A3E] hover:bg-[#09352C] disabled:opacity-70 text-white py-3.5 rounded-2xl text-sm font-bold shadow-xl border border-white/15"
            >
              {savingSettings
                ? isEn
                  ? 'Saving & Syncing...'
                  : 'កំពុងរក្សាទុក & បង្ហោះ...'
                : isEn
                  ? '💾 Save Official Settings (Sync to All Devices)'
                  : '💾 រក្សាទុកការកំណត់ផ្លូវការ (ចែករំលែកគ្រប់គ្នា)'}
            </button>
          </div>
        </motion.div>
      )}
      </AnimatePresence>
        </div>
      </div>

      {/* Mobile Fixed Bottom Quick Switcher for Core Staff Tabs */}
      <nav
        aria-label={isEn ? 'Mobile navigation' : 'ម៉ឺនុយរហ័សទូរស័ព្ទ'}
        className="lg:hidden no-print fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-1.5 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))] grid grid-cols-5 gap-1 shadow-[0_-4px_20px_rgba(15,23,42,0.06)]"
      >
        {(
          [
            { id: 'orders', label: isEn ? 'Orders' : 'ការកម្ម៉ង់', icon: <ClipboardList className="w-4 h-4 shrink-0" />, badge: pendingCount },
            { id: 'finance', label: isEn ? 'Finance' : 'ចំណូល', icon: <Wallet className="w-4 h-4 shrink-0" /> },
            { id: 'menu', label: isEn ? 'Menu' : 'ម៉ឺនុយ', icon: <Coffee className="w-4 h-4 shrink-0" /> },
            { id: 'qr', label: 'QR', icon: <QrCode className="w-4 h-4 shrink-0" /> },
            { id: 'settings', label: isEn ? 'Setup' : 'កំណត់', icon: <SlidersHorizontal className="w-4 h-4 shrink-0" /> },
          ] as Array<{ id: AdminTab; label: string; icon: React.ReactNode; badge?: number }>
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={`mob-nav-${tab.id}`}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`relative min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-bold transition-colors ${
                active
                  ? 'bg-[#E8F2EF] text-[#0D4A3E]'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <span className="relative">
                {tab.icon}
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 bg-amber-400 text-slate-900 font-mono-num tabular-nums text-[9px] font-extrabold min-w-[16px] h-4 px-1 rounded-full flex items-center justify-center">
                    {tab.badge}
                  </span>
                )}
              </span>
              <span className="truncate max-w-full">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Owner Receipt & Bank Slip Viewer Modal */}
      <AnimatePresence>
        {viewingReceiptOrder && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-[85] flex items-center justify-center p-3 sm:p-4"
            onClick={() => setViewingReceiptOrderId(null)}
          >
            <motion.div
              initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0, scale: 0.94, y: 10 }}
              transition={{ type: 'spring', damping: 28, stiffness: 360 }}
              className="bg-white rounded-3xl p-4 sm:p-5 max-w-md w-full space-y-3 shadow-2xl max-h-[90dvh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {(() => {
                const o = viewingReceiptOrder;
                const cust = o.customer || { name: '-', phone: '-' };
                const khrTotal = Math.round(Number(o.grandTotal || 0) * (shopSettings.khqrKhrRate || 4100));
                return (
                  <>
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-[#E8F2EF] text-[#0D4A3E] flex items-center justify-center shrink-0">
                          <ReceiptText className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-[#0D4A3E] truncate">
                            {isEn ? 'Order Receipt' : 'វិក្កយបត្រកម្ម៉ង់'} · {o.id}
                          </h3>
                          <p className="text-[11px] text-slate-500 font-mono-num">{o.timestamp}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setViewingReceiptOrderId(null)}
                        className="p-1.5 rounded-full bg-slate-100 hover:bg-slate-200 shrink-0"
                        aria-label={isEn ? 'Close' : 'បិទ'}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Formatted Thermal-style Receipt Box */}
                    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2.5 text-xs">
                      <div className="text-center border-b border-dashed border-slate-300 pb-2">
                        <p className="font-extrabold text-sm text-[#0D4A3E]">{shopSettings.brandTitle}</p>
                        {shopSettings.phoneHotline && (
                          <p className="text-[10px] text-slate-500 font-mono-num">
                            Tel: {shopSettings.phoneHotline}
                          </p>
                        )}
                      </div>

                      <div className="space-y-0.5 text-slate-700 border-b border-dashed border-slate-300 pb-2">
                        <p className="font-bold text-slate-900">
                          {o.type === 'dinein'
                            ? `🪑 ${isEn ? 'Dine-In · Table' : 'ញ៉ាំនៅហាង · តុលេខ'} #${cust.tableNum || 1}`
                            : `🛵 ${isEn ? 'Delivery' : 'ដឹកជញ្ជូន'}${cust.distanceKm ? ` (${cust.distanceKm} km)` : ''}`}
                        </p>
                        {o.type === 'delivery' && cust.addressName && (
                          <p className="text-[11px] text-slate-600">{cust.addressName}</p>
                        )}
                        <p>
                          {isEn ? 'Customer' : 'ភ្ញៀវ'}៖ <strong>{cust.name || '-'}</strong>
                          {cust.phone ? ` (${cust.phone})` : ''}
                        </p>
                        {cust.addressNote && (
                          <p className="text-[11px] text-amber-800 bg-amber-50 px-2 py-1 rounded-lg mt-1">
                            📝 {cust.addressNote}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5 border-b border-dashed border-slate-300 pb-2">
                        {(o.items || []).map((item, idx) => (
                          <div key={idx} className="flex justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900">
                                {item.qty}x {item.name}
                              </p>
                              {item.options && <p className="text-[10px] text-slate-500">{item.options}</p>}
                            </div>
                            <span className="font-bold font-mono-num shrink-0">
                              ${(Number(item.unitPrice || 0) * Number(item.qty || 1)).toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-slate-600">
                          <span>{isEn ? 'Subtotal' : 'សរុបទំនិញ'}</span>
                          <span className="font-mono-num">${Number(o.subtotal ?? o.grandTotal ?? 0).toFixed(2)}</span>
                        </div>
                        {Number(o.promoDisc || 0) > 0 && (
                          <div className="flex justify-between text-red-600">
                            <span>{isEn ? 'Promo Discount' : 'បញ្ចុះតម្លៃ Promo'}</span>
                            <span className="font-mono-num">-${Number(o.promoDisc).toFixed(2)}</span>
                          </div>
                        )}
                        {o.type === 'delivery' && (
                          <div className="flex justify-between text-slate-600">
                            <span>{isEn ? 'Delivery Fee' : 'ថ្លៃដឹកជញ្ជូន'}</span>
                            <span className="font-mono-num">${Number(o.fee || 0).toFixed(2)}</span>
                          </div>
                        )}
                        <div className="flex justify-between font-extrabold text-sm text-[#0D4A3E] pt-1 border-t border-slate-200">
                          <span>{isEn ? 'GRAND TOTAL' : 'សរុបរួម'}</span>
                          <span className="font-mono-num">
                            ${Number(o.grandTotal || 0).toFixed(2)} (~{khrTotal.toLocaleString('en-US')} ៛)
                          </span>
                        </div>
                      </div>

                      <div
                        className={`rounded-xl px-3 py-2 text-center font-bold border ${
                          o.paymentVerified
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {o.paymentVerified
                          ? `✓ ${isEn ? 'PAID' : 'ទូទាត់រួច'} (${o.payment})${o.paymentRef ? ` · Ref: ${o.paymentRef}` : ''}`
                          : `⚠️ ${isEn ? 'UNPAID' : 'មិនទាន់ទូទាត់'} · ${o.payment}`}
                      </div>
                    </div>

                    {/* Customer Bank Slip Screenshot if attached */}
                    {o.paymentSlipImg && (
                      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[#0D4A3E] flex items-center gap-1.5">
                            <ImageIcon className="w-3.5 h-3.5" />
                            <span>
                              {isEn ? 'Customer Bank Slip Screenshot' : 'រូបវិក្កយបត្រវេរប្រាក់ពីធនាគារ (Slip)'}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setPreviewSlipUrl(o.paymentSlipImg || null)}
                            className="text-[11px] font-bold text-sky-700 underline"
                          >
                            {isEn ? 'Zoom' : 'ពង្រីក'}
                          </button>
                        </div>
                        <img
                          src={o.paymentSlipImg}
                          alt="Customer bank slip"
                          onClick={() => setPreviewSlipUrl(o.paymentSlipImg || null)}
                          className="w-full max-h-64 object-contain rounded-xl border border-slate-200 bg-white cursor-zoom-in"
                        />
                      </div>
                    )}

                    {/* Fallback rendered receipt image for WebViews */}
                    {receiptPngFallback && (
                      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-1.5 text-center">
                        <p className="text-[11px] font-bold text-[#0D4A3E]">
                          {isEn
                            ? 'Long-press receipt image to Save / Print'
                            : 'ចុចឱ្យជាប់លើរូបវិក្កយបត្រ ដើម្បី Save ឬ Print'}
                        </p>
                        <img
                          src={receiptPngFallback}
                          alt={`Receipt ${o.id}`}
                          className="w-full max-w-[260px] mx-auto rounded-xl border border-slate-200 bg-white"
                        />
                      </div>
                    )}

                    {/* Action buttons */}
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => printOrderReceipt(o)}
                        className="bg-slate-100 hover:bg-slate-200 text-slate-900 font-bold py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Print Receipt' : 'Print វិក្កយបត្រ'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={savingReceiptPng}
                        onClick={() => handleSaveAdminReceiptPng(o)}
                        className="bg-[#E8F2EF] hover:bg-[#d5ebe4] disabled:opacity-60 text-[#0D4A3E] font-bold py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{savingReceiptPng ? '...' : isEn ? 'Save / Share PNG' : 'រក្សាទុក PNG'}</span>
                      </button>
                      {onSendOrderToTelegram && (
                        <button
                          type="button"
                          disabled={sendingTgOrderId === o.id}
                          onClick={() => handleResendOrderToTelegram(o.id)}
                          className="col-span-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-bold py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5"
                        >
                          {sendingTgOrderId === o.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {o.paymentSlipImg
                              ? isEn
                                ? 'Send Receipt & Slip to Telegram Bot'
                                : 'ផ្ញើវិក្កយបត្រ & រូប Slip ទៅ Telegram ហាង'
                              : isEn
                                ? 'Send Receipt to Telegram Bot'
                                : 'ផ្ញើវិក្កយបត្រទៅ Telegram ហាង'}
                          </span>
                        </button>
                      )}
                      {!o.paymentVerified && (
                        <button
                          type="button"
                          onClick={async () => {
                            unlockAudio();
                            await onMarkOrderPaid(o.id);
                          }}
                          className="col-span-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5"
                        >
                          <DollarSign className="w-3.5 h-3.5" />
                          <span>{isEn ? 'Mark Order as Paid' : 'បញ្ជាក់ទទួលប្រាក់រួចរាល់'}</span>
                        </button>
                      )}
                    </div>
                  </>
                );
              })()}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {previewSlipUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-[90] flex items-center justify-center p-4"
            onClick={() => setPreviewSlipUrl(null)}
          >
            <motion.div
              initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0, scale: 0.94, y: 10 }}
              transition={{ type: 'spring', damping: 28, stiffness: 360 }}
              className="bg-white rounded-3xl p-3 max-w-sm w-full space-y-2.5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-bold text-[#0D4A3E]">
                  {isEn ? 'Payment Slip' : 'រូបភាពវិក្កយបត្រវេរប្រាក់ (Slip)'}
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewSlipUrl(null)}
                  className="p-1.5 rounded-full bg-slate-100 hover:bg-slate-200"
                  aria-label={isEn ? 'Close' : 'បិទ'}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <img
                src={previewSlipUrl}
                alt="Payment Slip"
                className="w-full max-h-[70vh] object-contain rounded-2xl border border-slate-100 bg-slate-50"
              />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

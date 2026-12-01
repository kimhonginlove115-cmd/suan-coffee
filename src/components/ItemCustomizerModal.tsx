import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Flame, Minus, Plus, Snowflake, X } from 'lucide-react';
import type { AppLang, MenuItem, Topping } from '../types';
import { CAFE_ASSETS, getDiscountedPrice, handleImgFallback, resolveAssetUrl } from '../utils/cafeUtils';
import { getMenuDesc, getMenuName, getToppingName } from '../utils/i18n';

interface ItemCustomizerModalProps {
  lang?: AppLang;
  item: MenuItem | null;
  toppings: Topping[];
  existingCartQty?: number;
  onClose: () => void;
  onToast?: (msg: string) => void;
  onAddToCart: (payload: {
    name: string;
    img: string;
    qty: number;
    unitPrice: number;
    options: string;
  }) => void;
}

export function ItemCustomizerModal({
  lang = 'km',
  item,
  toppings,
  existingCartQty = 0,
  onClose,
  onToast,
  onAddToCart,
}: ItemCustomizerModalProps) {
  const isEn = lang === 'en';
  const [qty, setQty] = useState(1);
  const [temp, setTemp] = useState<'iced' | 'hot'>('iced');
  const [size, setSize] = useState<'M|0' | 'L|0.5'>('M|0');
  const [sugar, setSugar] = useState('75%');
  const [ice, setIce] = useState<'regular' | 'less' | 'none'>('regular');
  const [foodSpice, setFoodSpice] = useState<'regular' | 'mild' | 'spicy'>('regular');
  const [selectedToppings, setSelectedToppings] = useState<string[]>([]);
  const [note, setNote] = useState('');

  const remainingStock = useMemoOrNull(item, existingCartQty);

  useEffect(() => {
    if (!item) return;
    setQty(1);
    setTemp('iced');
    setSize('M|0');
    setSugar('75%');
    setIce('regular');
    setFoodSpice('regular');
    setSelectedToppings([]);
    setNote('');
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  const isDrink = item ? item.type !== 'food' : true;
  const basePrice = item ? getDiscountedPrice(item) : 0;
  const sizeExtra = isDrink ? parseFloat(size.split('|')[1]) || 0 : 0;
  const availableToppings = toppings.filter((t) => t.available);
  const toppingsExtra = isDrink
    ? availableToppings
        .filter((t) => selectedToppings.includes(String(t.id)))
        .reduce((s, t) => s + Number(t.price || 0), 0)
    : 0;
  const unitPrice = basePrice + sizeExtra + toppingsExtra;

  const toggleTopping = (id: string) => {
    setSelectedToppings((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const maxAllowedQty = remainingStock !== null ? remainingStock : 99;

  const handleConfirm = () => {
    if (!item) return;
    if (remainingStock !== null && remainingStock <= 0) {
      onToast?.(
        isEn
          ? `Maximum available stock for ${getMenuName(item, lang)} is already in your cart.`
          : `ចំនួនស្តុក ${getMenuName(item, lang)} ទាំងអស់ត្រូវបានដាក់ក្នុងកន្ត្រករួចហើយ!`
      );
      return;
    }
    let options = '';
    if (isDrink) {
      const szLabel = size.split('|')[0];
      const topNames = availableToppings
        .filter((t) => selectedToppings.includes(String(t.id)))
        .map((t) => getToppingName(t, lang));
      const tempLabel = isEn
        ? temp === 'hot'
          ? 'Hot'
          : 'Iced'
        : temp === 'hot'
          ? 'ក្តៅ (Hot)'
          : 'ត្រជាក់ (Iced)';
      const iceLabel = isEn
        ? ice === 'less'
          ? 'Less Ice'
          : ice === 'none'
            ? 'No Ice'
            : 'Normal Ice'
        : ice === 'less'
          ? 'ទឹកកកតិច'
          : ice === 'none'
            ? 'អត់ទឹកកក'
            : 'ទឹកកកធម្មតា';
      options = `${tempLabel}, Size ${szLabel}, ${isEn ? 'Sweet' : 'ផ្អែម'} ${sugar}${
        temp === 'hot' ? '' : `, ${iceLabel}`
      }${topNames.length ? `, +${topNames.join(', ')}` : ''}`;
    } else {
      options = isEn
        ? foodSpice === 'mild'
          ? 'Non-Spicy'
          : foodSpice === 'spicy'
            ? 'Spicy / Hot'
            : 'Regular'
        : foodSpice === 'mild'
          ? 'អត់ហឹរ'
          : foodSpice === 'spicy'
            ? 'ហឹរ/ក្តៅ'
            : 'ធម្មតា';
    }
    if (note.trim()) options += ` (${note.trim()})`;
    onAddToCart({
      name: getMenuName(item, lang),
      img: resolveAssetUrl(item.img, CAFE_ASSETS.icedLatte),
      qty: Math.min(maxAllowedQty, Math.max(1, qty)),
      unitPrice,
      options,
    });
    onClose();
  };

  const displayName = item ? getMenuName(item, lang) : '';
  const displayDesc = item ? getMenuDesc(item, lang) : '';

  return (
    <AnimatePresence>
      {item && (
        <motion.div
          key="customizer-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-slate-950/55 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            key={item.id}
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 30, opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl max-h-[90dvh]"
          >
            <div className="p-4 sm:p-5 pb-3 border-b border-slate-100 flex justify-between items-start gap-3 shrink-0">
              <div className="flex gap-3 items-center min-w-0">
                <img
                  src={resolveAssetUrl(item.img, CAFE_ASSETS.icedLatte)}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  onError={(e) => handleImgFallback(e, CAFE_ASSETS.icedLatte)}
                  className="w-16 h-16 rounded-2xl object-cover bg-slate-100 shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="font-bold text-base text-slate-900 truncate">{displayName}</h3>
                  <p className="text-xs text-slate-500 line-clamp-2">{displayDesc}</p>
                  <p className="text-sm font-bold font-mono-num text-[#0D4A3E] mt-0.5">
                    ${basePrice.toFixed(2)}
                    {item.discount > 0 ? ` (-${item.discount}%)` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={isEn ? 'Close' : 'បិទ'}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center bg-slate-100 hover:bg-slate-200 rounded-full shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-3.5 space-y-3">
            {isDrink ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2 text-xs font-bold">
                  {(['iced', 'hot'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTemp(t)}
                      className={`border rounded-xl py-2.5 px-3 transition-colors flex items-center justify-center gap-1.5 ${
                        temp === t
                          ? 'bg-[#0D4A3E] text-white border-[#0D4A3E]'
                          : 'border-slate-200 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      {t === 'iced' ? (
                        <Snowflake className="w-3.5 h-3.5" />
                      ) : (
                        <Flame className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {t === 'iced'
                          ? isEn
                            ? 'Iced'
                            : 'ត្រជាក់ (Iced)'
                          : isEn
                            ? 'Hot'
                            : 'ក្តៅ (Hot)'}
                      </span>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setSize('M|0')}
                    className={`border rounded-xl py-2.5 px-3 text-left transition-colors ${
                      size === 'M|0'
                        ? 'bg-[#E8F2EF] border-[#0D4A3E] text-[#0D4A3E]'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    Medium (M)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSize('L|0.5')}
                    className={`border rounded-xl py-2.5 px-3 text-left transition-colors ${
                      size === 'L|0.5'
                        ? 'bg-[#E8F2EF] border-[#0D4A3E] text-[#0D4A3E]'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    Large (L) +$0.50
                  </button>
                </div>

                <div>
                  <p className="text-[11px] font-semibold text-slate-500 mb-1.5">
                    {isEn ? 'Sweetness Level' : 'កម្រិតផ្អែម'}
                  </p>
                  <div className="grid grid-cols-4 gap-1.5 text-xs font-bold">
                    {['0%', '50%', '75%', '100%'].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSugar(s)}
                        className={`border rounded-xl py-2 transition-colors ${
                          sugar === s
                            ? 'bg-[#0D4A3E] text-white border-[#0D4A3E]'
                            : 'border-slate-200 text-slate-700'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>

                {temp === 'iced' && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 mb-1.5">
                      {isEn ? 'Ice Level' : 'កម្រិតទឹកកក'}
                    </p>
                    <div className="grid grid-cols-3 gap-1.5 text-xs font-bold">
                      {(
                        [
                          ['regular', isEn ? 'Normal' : 'ធម្មតា'],
                          ['less', isEn ? 'Less Ice' : 'ទឹកកកតិច'],
                          ['none', isEn ? 'No Ice' : 'អត់ទឹកកក'],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setIce(id)}
                          className={`border rounded-xl py-2 transition-colors ${
                            ice === id
                              ? 'bg-[#0D4A3E] text-white border-[#0D4A3E]'
                              : 'border-slate-200 text-slate-700'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {availableToppings.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-slate-500">
                      {isEn ? 'Add Toppings' : 'បន្ថែម Topping'}
                    </p>
                    {availableToppings.map((t) => {
                      const checked = selectedToppings.includes(String(t.id));
                      return (
                        <label
                          key={t.id}
                          className={`border rounded-xl px-3 py-2 flex items-center justify-between text-xs cursor-pointer transition-colors ${
                            checked ? 'border-[#0D4A3E] bg-[#E8F2EF]' : 'border-slate-200'
                          }`}
                        >
                          <span className="font-medium text-slate-800">
                            {getToppingName(t, lang)} (+${Number(t.price).toFixed(2)})
                          </span>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleTopping(String(t.id))}
                            className="accent-[#0D4A3E] w-4 h-4"
                          />
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2 mt-3 border-t border-slate-100 pt-3.5 text-xs font-bold">
                {(
                  [
                    ['regular', isEn ? 'Regular' : 'ធម្មតា'],
                    ['mild', isEn ? 'Non-Spicy' : 'អត់ហឹរ'],
                    ['spicy', isEn ? 'Spicy / Hot' : 'ហឹរ/ក្តៅ'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFoodSpice(id)}
                    className={`border rounded-xl py-2.5 transition-colors ${
                      foodSpice === id
                        ? 'bg-[#0D4A3E] text-white border-[#0D4A3E]'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={isEn ? 'Special instructions...' : 'ចំណាំបន្ថែម...'}
              className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-base sm:text-xs focus:outline-none focus:border-[#0D4A3E]"
            />
            </div>

            <div className="p-4 sm:px-5 border-t border-slate-100 bg-white shrink-0 flex items-center gap-3">
              <div className="flex items-center border border-slate-200 rounded-xl">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  aria-label={isEn ? 'Decrease quantity' : 'បន្ថយចំនួន'}
                  className="min-h-[42px] px-3 text-slate-700 hover:bg-slate-50 rounded-l-xl"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="px-3 text-sm font-bold font-mono-num">{qty}</span>
                <button
                  type="button"
                  disabled={qty >= maxAllowedQty}
                  onClick={() => {
                    if (qty >= maxAllowedQty) {
                      onToast?.(
                        isEn
                          ? `Only ${maxAllowedQty} available to add.`
                          : `អាចបន្ថែមបានច្រើនបំផុត ${maxAllowedQty} ប៉ុណ្ណោះ!`
                      );
                      return;
                    }
                    setQty((q) => Math.min(maxAllowedQty, q + 1));
                  }}
                  aria-label={isEn ? 'Increase quantity' : 'បន្ថែមចំនួន'}
                  className="min-h-[42px] px-3 text-slate-700 hover:bg-slate-50 rounded-r-xl disabled:opacity-40"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                disabled={remainingStock !== null && remainingStock <= 0}
                onClick={handleConfirm}
                className="flex-1 bg-[#0D4A3E] hover:bg-[#09352C] disabled:bg-slate-300 text-white font-bold py-3 rounded-xl text-sm font-mono-num transition-colors active:scale-[0.98]"
              >
                {remainingStock !== null && remainingStock <= 0
                  ? isEn
                    ? 'Stock Limit Reached'
                    : 'ពេញស្តុកហើយ'
                  : `${isEn ? 'Add to Cart' : 'ដាក់កន្ត្រក'} · $${(unitPrice * qty).toFixed(2)}`}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function useMemoOrNull(item: MenuItem | null, existingCartQty: number): number | null {
  if (!item || typeof item.stockQty !== 'number' || !Number.isFinite(item.stockQty)) return null;
  return Math.max(0, Math.round(item.stockQty) - Math.max(0, Math.round(existingCartQty)));
}

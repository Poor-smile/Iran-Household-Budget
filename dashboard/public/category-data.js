(() => {
  'use strict';

  // Match trends.parse: the raw 1404 payroll columns overlap the corresponding
  // net wages. DARAMAD11 includes both non-employment cash income and subsidy.
  const aliases = new Map(Object.entries({
    gross: 'net',
    DARAMAD01: 'Cash_Public', DARAMAD02: 'NonCash_Public', DARAMAD03: 'Cash_Public',
    DARAMAD04: 'Cash_Private', DARAMAD05: 'NonCash_Private', DARAMAD06: 'Cash_Private',
    DARAMAD07: 'Cash_Agricultural', DARAMAD08: 'NonCash_Agricultural',
    DARAMAD09: 'Cash_NonAgricultural', DARAMAD10: 'NonCash_NonAgricultural',
    DARAMAD12: 's06', DARAMAD13: 'Cash_Cooperative', DARAMAD14: 'NonCash_Cooperative',
    DARAMAD15: 'Cash_Cooperative', DARAMAD16: 's04'
  }));
  const gross = new Set(['gross', 'DARAMAD03', 'DARAMAD06', 'DARAMAD15']);

  function create(catalog) {
    const index = new Map(catalog.items.map(item => [item.id, item]));
    const group = (id, label, ids, parent = null) => ({id, label, ids: [...ids], parent});
    const children = id => index.get(id)?.children ?? [];
    const families = parents => parents.filter(id => children(id).length)
      .map(id => group(id, index.get(id).label, children(id), id));
    const components = ['housing','energy','water_services','energy_fees'];
    const detailed = components.every(k => index.has(k));
    const expenses = children('net').flatMap(k => detailed && k==='h04' ? components : [k]);
    const income = children('income');
    const raw = catalog.items.filter(item => /^DARAMAD\d{2}$/.test(item.id)).map(item => item.id);
    const baskets = catalog.items.filter(item => item.kind === 'basket' && !expenses.includes(item.id)).map(item => item.id);

    // The total is a separate choice. In particular, summing item records
    // cannot reproduce the official totals in years without a detailed file.
    const sections = [
      {id: 'totals', label: 'جمع‌های کل', groups: [
        group('all-totals', 'کل هزینه و درآمد', ['net', 'gross', 'income'])
      ]},
      {id: 'expenses', label: 'گروه‌های هزینه', groups: [
        group('expense-groups', 'گروه‌های هزینهٔ خالص', expenses, detailed ? null : 'net')
      ]},
      {id: 'items', label: 'کالاها و خدمات', groups: families(expenses)},
      {id: 'income', label: 'گروه‌های درآمد', groups: [
        group('income-groups', 'منابع درآمد خانوار', income, 'income')
      ]},
      {id: 'sources', label: 'جزئیات درآمد', groups: families(income)},
      {id: 'raw', label: 'ستون‌های اصلی ۱۴۰۴', groups: [
        group('raw-1404', 'ستون‌های درآمد در خلاصهٔ ۱۴۰۴', raw)
      ]},
      ...(detailed ? [{id:'original',label:'جمع تفکیک‌نشده',groups:[
        group('original-h04','جمع اصلی پرسشنامه', ['h04'])
      ]}] : []),
      ...(baskets.length ? [{id: 'baskets', label: 'سبدهای پیشنهادی', groups: [
        group('suggested', 'سبدهای پیشنهادی', baskets)
      ]}] : [])
    ];

    const cache = new Map();
    function leaves(key) {
      const id = aliases.get(key) ?? key;
      if (cache.has(id)) return cache.get(id);
      const parts = id === 'DARAMAD11' ? ['s05', 's04'] : children(id);
      const result = parts.length ? parts.flatMap(leaves) : [id];
      cache.set(id, result);
      return result;
    }

    function validate(ids, split = 'none', metric = 'cost') {
      if (!['none', 'area', 'province', 'decile', 'item'].includes(split) ||
          !['cost', 'quantity', 'share'].includes(metric)) {
        return 'نوع مقایسه، شاخص یا مبنا معتبر نیست.';
      }
      const keys = Array.from(ids ?? []);
      if (!keys.length) return 'دست‌کم یک شاخص یا کالا انتخاب کنید.';
      if (new Set(keys).size !== keys.length || keys.some(k => !index.has(k))) {
        return 'یک یا چند شاخص ناشناخته یا تکراری است.';
      }
      if (split === 'item' && keys.length > 100) {
        return 'برای مقایسهٔ جداگانه حداکثر ۱۰۰ قلم را انتخاب کنید.';
      }
      if (metric === 'quantity' && keys.some(k => index.get(k).unit !== 'kg')) {
        return 'برای همهٔ اقلام انتخابی مقدار قابل قیاس به کیلوگرم موجود نیست.';
      }
      if (metric === 'share' && keys.some(k => gross.has(k))) {
        return 'مبلغ ناخالص جزء جمع خالص نیست. نمایش مبلغ را انتخاب کنید.';
      }
      if (split === 'item' || keys.length === 1) return '';
      const isIncome = k => index.get(k).kind === 'income';
      if (keys.some(k => isIncome(k) !== isIncome(keys[0]))) {
        return 'برای مقایسهٔ درآمد و هزینه، تفکیک بر اساس شاخص را انتخاب کنید.';
      }
      const used = new Set();
      for (const key of keys) {
        for (const leaf of leaves(key)) {
          if (used.has(leaf)) {
            return 'اجزای انتخابی هم‌پوشانی دارند. برای جلوگیری از دوباره‌شماری، گروه یا جزء تکراری را بردارید یا بر اساس شاخص مقایسه کنید.';
          }
          used.add(leaf);
        }
      }
      return '';
    }

    return {sections, validate};
  }

  window.CategoryData = {create};
})();

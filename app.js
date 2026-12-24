'use strict';
const months=['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran','Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'];
const ids=['month','year','gross','dailyGross','raiseRate','actualDays','premiumDays','overtime','holiday','night','leave','taxRate','taxCredit','taxMode','previousTaxBase','minimum','privateInsurance','disability','premiumRate','overtimeFactor','holidayFactor','nightRate','hoursPerDay','unionFactor','clothing','social','serviceYears','serviceUnit','otherGross','otherDeduction','transportEligible','transportRate','mealEligible','mealRate'];
const $=id=>document.getElementById(id),fmt=n=>new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'}).format(n),round=n=>Math.round((n+Number.EPSILON)*100)/100;
const netAmountFormat = new Intl.NumberFormat('tr-TR', {
 minimumFractionDigits: 2,
 maximumFractionDigits: 2,
});
const formatNet = amount => netAmountFormat.format(amount) + '₺';

$('month').innerHTML=months.map((m,i)=>`<option value="${i}" ${i===new Date().getMonth()?'selected':''}>${m}</option>`).join('');
$('year').value=new Date().getFullYear();
const bundledTaxRules = {
  2026: { minimum: 33030, employeePremiumRate: 0.15, stampRate: 0.00759,
    brackets: [[190000, 0.15], [400000, 0.20], [1500000, 0.27], [5300000, 0.35], [null, 0.40]] },
  2027: { minimum: 42966, employeePremiumRate: 0.15, stampRate: 0.00759, brackets: null }
};
const minimumByYear = { 2026: '33030', 2027: '42966' };
function updateMinimumForYear() {
 const minimum = bundledTaxRules[$('year').value]?.minimum;
 if (minimum !== undefined) $('minimum').value = String(minimum);
}
updateMinimumForYear();

const num=id=>Number($(id).value)||0;
const payDays = 30;
function syncPremiumDays() {
 $('premiumDays').value = $('actualDays').value;
}
function snapshot(){return Object.fromEntries(ids.map(id=>[id,$(id).type==='checkbox'?$(id).checked:$(id).value]));}
function restore(data){data={taxMode:'manual',previousTaxBase:'',minimum:minimumByYear[data.year],transportRate:'80',transportEligible:'0',mealEligible:'0',mealRate:$('mealRate').defaultValue,raiseRate:'0',dailyGross:'',...data};if(data.premiumDays===undefined)data.premiumDays=data.actualDays??'0';if(data.service!==undefined && data.serviceYears===undefined){data={...data,serviceYears:String(round(Number(data.service)/26.16)),serviceUnit:'26.16'};}for(const id of ids)if(data[id]!==undefined){if($(id).type==='checkbox')$(id).checked=data[id]===true||data[id]==='true';else $(id).value=data[id];}calculate();}
// Keep option 1 for saved records that used the double-ride rate.
const transportMultipliers = new Map([['1', 2], ['2', 1]]);

function calculateTransportNet() {
 const multiplier = transportMultipliers.get($('transportEligible').value) ?? 0;
 const dailyRate = Math.max(0, num('transportRate')) * multiplier;
 return round(Math.max(0, num('actualDays')) * dailyRate);
}

function showTransportPreview() {
 const rate = Math.max(0, num('transportRate'));
 const options = $('transportEligible').options;
 options[1].textContent = 'Tek vasıta (' + fmt(rate) + '/gün)';
 options[2].textContent = 'Çift vasıta (' + fmt(2 * rate) + '/gün)';
 const visible = transportMultipliers.has($('transportEligible').value);
 $('transport-preview').hidden = !visible;
 $('transport-net-preview').textContent = visible ? fmt(calculateTransportNet()) : '';
}


function calculateMealNet() {
 return $('mealEligible').value === '1'
  ? round(Math.max(0, num('actualDays')) * Math.max(0, num('mealRate')))
  : 0;
}

function showMealPreview() {
 const visible = $('mealEligible').value === '1';
 $('meal-preview').hidden = !visible;
 $('meal-net-preview').textContent = visible ? fmt(calculateMealNet()) : '';
}

function grossWithRaise() {
 const base = num('gross');
 const rate = num('raiseRate');
 return base >= 0 && rate >= 0 ? round(base * (1 + rate / 100)) : NaN;
}

function showRaisedGross(gross = grossWithRaise()) {
 $('raisedGross').value = Number.isFinite(gross) ? fmt(gross) : '—';
}

const wageStorageKey = 'tse-maas-wage-settings';
const wageFields = ['gross', 'dailyGross', 'raiseRate'];
try {
 const savedWages = JSON.parse(localStorage.getItem(wageStorageKey) || '{}');
 for (const id of wageFields) {
  if (typeof savedWages[id] === 'string') $(id).value = savedWages[id];
 }
} catch {
 // Keep the form defaults if settings cannot be read.
}

$('saveWages').onclick = () => {
 const invalid = wageFields.find(id => !$(id).checkValidity() || (id === 'gross' && !$(id).value));
 if (invalid) {
  $('wageStatus').textContent = 'Ücret ve zam alanlarını kontrol edin.';
  $(invalid).focus();
  return;
 }
 try {
  const wages = Object.fromEntries(wageFields.map(id => [id, $(id).value]));
  localStorage.setItem(wageStorageKey, JSON.stringify(wages));
  $('wageStatus').textContent = 'Ücret ayarları bu tarayıcıya kaydedildi.';
 } catch {
  $('wageStatus').textContent = 'Ücret ayarları kaydedilemedi.';
 }
};

function taxAt(base, brackets) {
 let lower = 0;
 let tax = 0;
 for (const [upper, rate] of brackets) {
  const limit = upper ?? Infinity;
  tax += Math.max(0, Math.min(base, limit) - lower) * rate;
  if (base <= limit) break;
  lower = limit;
 }
 return round(tax);
}

function previousTaxBaseForPeriod() {
 const input = $('previousTaxBase');
 if (input.validity.badInput) return null;
 if (input.value !== '') {
  const value = Number(input.value);
  return Number.isFinite(value) && value >= 0 ? value : null;
 }
 const month = num('month');
 if (month === 0) return 0;
 const prior = storage()[months[month - 1] + ' ' + num('year')]?.closingTaxBase;
 return Number.isFinite(prior) && prior >= 0 ? prior : null;
}

function updateTaxBaseHint() {
 const previous = previousTaxBaseForPeriod();
 $('taxBaseCarry').textContent = previous === null
  ? 'Önceki ayın kaydı yoksa bordrodaki devreden matrahı gir.'
  : 'Hesapta kullanılan devreden matrah ' + fmt(previous);
}

function calculateTaxes(taxBase, employeeGross) {
 const rule = bundledTaxRules[$('year').value];
 const automatic = $('taxMode').value === 'auto';
 $('taxRate').readOnly = $('taxCredit').readOnly = $('minimum').readOnly = automatic;
 if (!automatic) {
  $('taxStatus').textContent = '';
  return {
   incomeTax: Math.max(0, round(taxBase * num('taxRate') / 100 - num('taxCredit'))),
   stamp: round(Math.max(0, employeeGross - num('minimum')) * .00759),
  };
 }
 if (rule) $('minimum').value = String(rule.minimum);
 if (!rule?.brackets) {
  $('taxStatus').textContent = 'Bu yıl için doğrulanmış vergi tarifesi bekleniyor. Elle giriş seçeneğini kullanabilirsin.';
  return;
 }
 const month = num('month');
 const before = previousTaxBaseForPeriod();
 if (before === null) {
  $('taxStatus').textContent = 'Önceki aylardan devreden kümülatif vergi matrahını gir.';
  return;
 }
 const minimumBase = round(rule.minimum * (1 - rule.employeePremiumRate));
 const exemption = round(taxAt(minimumBase * (month + 1), rule.brackets) - taxAt(minimumBase * month, rule.brackets));
 const monthlyTax = round(taxAt(before + Math.max(0, taxBase), rule.brackets) - taxAt(before, rule.brackets));
 const appliedExemption = Math.min(monthlyTax, exemption);
 $('taxCredit').value = appliedExemption.toFixed(2);
 $('taxRate').value = taxBase > 0 ? (monthlyTax / taxBase * 100).toFixed(2) : '0';
 $('taxStatus').textContent = 'Oran alanında istisna öncesi efektif vergi oranı gösterilir.';
 return {
  incomeTax: round(monthlyTax - appliedExemption),
  stamp: round(Math.max(0, employeeGross - rule.minimum) * rule.stampRate),
 };
}

function calculate(){
 updateTaxBaseHint();
 showMealPreview();
 const gross=grossWithRaise(),hrs=num('hoursPerDay');
 showRaisedGross(gross);
 const day = $('dailyGross').value === ''
  ? gross / payDays
  : num('dailyGross') * (1 + num('raiseRate') / 100);
 if(hrs<=0||!Number.isFinite(gross)||!Number.isFinite(day)||day<0||$('dailyGross').validity.badInput){showTransportPreview();$('result').hidden=true;$('net').textContent='Hatalı giriş';$('status').textContent='Günlük çalışma saati pozitif, brüt ücretler ve zam oranı sıfır veya daha fazla olmalı';return;}
 const overtime=round(num('overtime')*day*num('overtimeFactor'));
 const holiday=round(num('holiday')*day*num('holidayFactor'));
 const night=round(num('night')*day/hrs*num('nightRate')/100);
 const premium=round(day*num('premiumDays')*num('premiumRate')/100);
 const mesai=round(overtime+holiday);
 const service=round(num('serviceYears')*num('serviceUnit'));
 const employeeGross=round(gross+mesai+night+premium+num('clothing')+num('social')+service+num('otherGross'));
 const sgkBase=round(Math.max(0,employeeGross));
 const insurance=round(sgkBase*.09),gss=round(sgkBase*.05),unemployment=round(sgkBase*.01),union=round(day*num('unionFactor'));
 const taxBase=round(employeeGross-insurance-gss-unemployment-union-num('privateInsurance')-num('disability'));
 const taxes = calculateTaxes(taxBase, employeeGross);
 if (!taxes) {
  $('net').textContent = formatNet(0);
  $('result').hidden = true;
  
  $('status').textContent = 'Vergi hesabı için gerekli bilgiler eksik.';
  return;
 }
 const {incomeTax, stamp} = taxes;
 const deductions=round(insurance+gss+unemployment+union+incomeTax+stamp+num('otherDeduction'));
 const transportNet = calculateTransportNet();
 const mealNet = calculateMealNet();
 const net = round(employeeGross - deductions + transportNet + mealNet);
 showTransportPreview();
 $('result').hidden = false;
 
 $('period').textContent=periodLabel();$('net').textContent=formatNet(net);$('status').textContent='Tahmini hesaplama · Kesin bordro değildir';
 const grossEntries = num('raiseRate') > 0
  ? [['Temel brüt ücret',num('gross')],['Brüt zam tutarı',round(gross-num('gross'))],['Zamlı brüt ücret',gross]]
  : [['Temel brüt ücret',gross]];
 const entries=[...grossEntries,['Normal mesai (brüt)',overtime],['Bayram mesaisi (brüt)',holiday],['Toplam mesai (brüt)',mesai],['Gece çalışma zammı',night],['İş primi',premium],['Giyim yardımı',num('clothing')],['Sosyal yardım',num('social')],['Hizmet zammı ('+num('serviceYears')+' yıl)',service],['Diğer brüt',num('otherGross')],['Çalışan brüt kazanç',employeeGross],['SGK prime esas tahmini kazanç',sgkBase],['İşçi sigorta primi',-insurance],['GSS işçi primi',-gss],['İşsizlik sigortası',-unemployment],['Sendika aidatı',-union],['Vergiye esas ücret',taxBase],['Gelir vergisi',-incomeTax],['Damga vergisi',-stamp],['Diğer kesinti',-num('otherDeduction')],['Kesintiler toplamı',-deductions],['Ulaşım yardımı (net)',transportNet],['Yemek yardımı (net)',mealNet],['NET MAAŞ',net]];
 $('rows').innerHTML=entries.map(([name,value],i)=>`<div class="line ${i===entries.length-1?'total':''}"><span>${name}</span><b>${fmt(value)}</b></div>`).join('');
 const before = previousTaxBaseForPeriod();
 return {net, closingTaxBase: before === null ? null : round(before + Math.max(0, taxBase))};
}
function storage(){try{return JSON.parse(localStorage.getItem('tse-maas-records')||'{}')}catch{return {}}}
function showSaved(){const data=storage();const keys=Object.keys(data).sort().reverse();$('saved').innerHTML=keys.length?'':'<p class="muted">Henüz kayıt bulunmuyor.</p>';for(const key of keys){const line=document.createElement('div');line.className='saved-item';const name=document.createElement('span');name.textContent=key+' · '+fmt(data[key].net);const load=document.createElement('button');load.type='button';load.textContent='Aç';load.onclick=()=>{try{if(!data[key]||!data[key].values)throw new Error('Kayıt bilgisi eksik');restore(data[key].values);$('status').textContent=key+' kaydı açıldı · Tahmini hesaplama';$('result').scrollIntoView({behavior:'smooth',block:'start'});}catch(e){alert('Kayıt açılamadı: '+e.message);}};const del=document.createElement('button');del.textContent='Sil';del.className='del';del.onclick=()=>{if(confirm(key+' kaydı silinsin mi?')){const all=storage();delete all[key];localStorage.setItem('tse-maas-records',JSON.stringify(all));showSaved();calculate()}};line.append(name,load,del);$('saved').append(line)}}
function periodLabel(){return months[num('month')]+' '+num('year');}
$('calculate').onclick = () => saveCurrentMonth(calculate());
function saveCurrentMonth(result) {
 const notice = $('saveMonthHelp');
 if (!result || ids.some(id => !$(id).checkValidity())) {
  notice.textContent = 'Geçerli bir hesap oluşunca bu ay otomatik kaydedilir.';
  return;
 }
 try {
  const all = storage();
  const key = periodLabel();
  all[key] = {...result, values: snapshot()};
  localStorage.setItem('tse-maas-records', JSON.stringify(all));
  showSaved();
  notice.textContent = result.closingTaxBase === null
   ? key + ' kaydedildi. Matrah aktarımı için devreden matrahı gir.'
   : key + ' kaydedildi. Vergi matrahı sonraki aya taşınacak.';
 } catch {
  notice.textContent = 'Bu ay tarayıcıya kaydedilemedi.';
 }
}

$('print').onclick=()=>{
  if($('result').hidden){alert('Önce maaşı hesaplayın.');return;}
  // Open a dedicated printable view: iOS Safari supports Share > Print / Save to Files.
  const printable=`<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TSE Maaş Dökümü - ${periodLabel()}</title><style>body{font:15px -apple-system,BlinkMacSystemFont,Arial,sans-serif;color:#222;max-width:780px;margin:24px auto;padding:12px}h1{color:#a51b2c;font-size:24px}h2{font-size:19px}.line{display:flex;justify-content:space-between;gap:16px;border-bottom:1px solid #ddd;padding:8px 0}.line b{white-space:nowrap}.total{font-size:18px;font-weight:700;color:#a51b2c}button{background:#a51b2c;color:white;border:0;border-radius:8px;padding:12px 16px;font-size:16px;margin:10px 0}@media print{button,.help{display:none!important}body{margin:0;padding:0}.line{break-inside:avoid}}</style></head><body><h1>TSE Maaş Hesaplama</h1><p><b>Dönem:</b> ${periodLabel()}</p><h2>Net maaş: ${$('net').textContent}</h2><div>${$('rows').innerHTML}</div><p style="font-size:12px;color:#666">Tahmini hesaplama, resmî bordro değildir.</p><button onclick="window.print()">Yazdır / PDF olarak kaydet</button><p class="help">iPhone: Paylaş menüsü → Yazdır → Önizlemeyi büyüt → Paylaş → Dosyalara Kaydet.</p></body></html>`;
  const w=window.open('','_blank');
  if(!w){window.print();return;}
  w.document.open();w.document.write(printable);w.document.close();w.focus();
};
const payrollSettingsKey = 'tse-maas-payroll-settings';
const sharedPayrollFields = ['transportRate', 'mealRate', 'privateInsurance', 'disability',
 'premiumRate', 'overtimeFactor', 'holidayFactor', 'nightRate', 'hoursPerDay',
 'unionFactor', 'clothing', 'social', 'serviceUnit', 'otherGross', 'otherDeduction'];
const manualTaxFields = ['minimum', 'taxRate', 'taxCredit'];
let payrollSettings = {};
try {
 payrollSettings = JSON.parse(localStorage.getItem(payrollSettingsKey) || '{}') || {};
} catch {
 // Use defaults if local storage cannot be read.
}

function loadYearTaxSettings() {
 updateMinimumForYear();
 const saved = payrollSettings.taxByYear?.[$('year').value];
 for (const id of manualTaxFields) {
  if (typeof saved?.[id] === 'string') $(id).value = saved[id];
  else if (id !== 'minimum' || !bundledTaxRules[$('year').value]) $(id).value = $(id).defaultValue;
 }
}

for (const id of sharedPayrollFields) {
 const value = payrollSettings.shared?.[id];
 if (typeof value === 'string') $(id).value = value;
}
if (payrollSettings.taxMode === 'auto') $('taxMode').value = 'auto';
loadYearTaxSettings();

$('savePayrollSettings').onclick = () => {
 const automatic = $('taxMode').value === 'auto';
 const fields = automatic ? sharedPayrollFields : [...sharedPayrollFields, ...manualTaxFields];
 const status = $('payrollSettingsStatus');
 const invalid = fields.find(id => !$(id).checkValidity() || $(id).value === '');
 if (invalid) {
  status.textContent = 'Kaydetmeden önce boş veya geçersiz alanı düzelt.';
  $(invalid).focus();
  return;
 }
 const values = list => Object.fromEntries(list.map(id => [id, $(id).value]));
 const taxByYear = {...payrollSettings.taxByYear};
 if (!automatic) taxByYear[$('year').value] = values(manualTaxFields);
 const settings = {shared: values(sharedPayrollFields), taxByYear, taxMode: $('taxMode').value};
 try {
  localStorage.setItem(payrollSettingsKey, JSON.stringify(settings));
  payrollSettings = settings;
  status.textContent = 'Ayarlar bu tarayıcıya kaydedildi.';
 } catch {
  status.textContent = 'Ayarlar kaydedilemedi.';
 }
};

$('taxMode').addEventListener('input', () => {
 if ($('taxMode').value === 'manual') loadYearTaxSettings();
});
$('year').addEventListener('input', loadYearTaxSettings);
for (const id of ['year', 'month']) {
 $(id).addEventListener('input', () => { $('previousTaxBase').value = ''; });
}
$('actualDays').addEventListener('input', syncPremiumDays);
for (const id of ids) {
 $(id).addEventListener('input', calculate);
 if (id !== 'month' && id !== 'year') {
  $(id).addEventListener('change', () => saveCurrentMonth(calculate()));
 } else {
  $(id).addEventListener('input', () => {
   $('saveMonthHelp').textContent = 'Bilgileri değiştirdiğinde geçerli hesap bu tarayıcıya otomatik kaydedilir.';
  });
 }
}
showSaved();
calculate();

if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));

for (const field of document.querySelectorAll('input[type="number"]')) {
  let clearedZero = false;
  field.addEventListener('focus', () => {
    clearedZero = field.valueAsNumber === 0;
    if (clearedZero) field.value = '';
  });
  field.addEventListener('blur', () => {
    if (clearedZero && field.value === '' && !field.validity.badInput) {
      field.value = '0';
      field.dispatchEvent(new Event('input'));
    }
    clearedZero = false;
  });
}

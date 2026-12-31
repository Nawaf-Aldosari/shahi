// يبني وصفة على ذوقك. القاعدة: الموية الأحر والوقت الأطول يطلعون مرارة أكثر، والأهدأ يطلع أحلى وأنعم، وكثرة الورق تزيد القوة
export const TASTE = [['floral', 'زهري أو وردي'], ['sweet', 'حلو وناعم'], ['balanced', 'متوازن'], ['rich', 'غني وثقيل']];
export const BITTER = [['none', 'بدون مرارة'], ['some', 'مرارة خفيفة'], ['more', 'مر']];
export const BODY = [['light', 'خفيف'], ['medium', 'متوسط'], ['strong', 'قوي']];

// شاهي عطره زهري من طبيعته أو معطر بالزهور
const FLORAL = new Set('silverneedle baimudan jasminesilver whiterose yueguangbai ceylonsilver tieguanyin alishan lishan shanlinxi dayuling dancong milanxiang yashixiang huangguanyin huangjingui maoxie baozhong fourseasons osmanthusoolong orientalbeauty darjeeling darjeeling1 nepalblack nuwaraeliya roseblack earlgreylavender jasmine jasminepearls maofeng taipinghoukui lotusgreen osmanthusgreen rosegreen chrysanthemumpuerh chamomile chrysanthemum rosebuds lavender lavendervanilla chamomilelavender chamomilevanilla tulsirose linden elderflower hibiscusrose flowersblend osmanthus honeysuckle'.split(' ').map(k => `c-${k}`));
const HERB_BITTER = new Set(['c-mate', 'c-roastedmate', 'c-sage', 'c-rosemary', 'c-oliveleaf', 'c-chamomile', 'c-chamomilelavender', 'c-lavender']);
const FLOOR = { white: 70, green: 50, black: 85, oolong: 80, puerh: 85, other: 70 };

export const isFloral = t => FLORAL.has(t.id);
export const canBitter = t => t.type !== 'herbal' || HERB_BITTER.has(t.id);

export function advise(t, { taste, bitter, body }) {
  if (!canBitter(t)) bitter = 'some';
  const T = { floral: [0, .8, 1.1], sweet: [-5, 1.1, 1], balanced: [0, 1, 1], rich: [5, 1.1, 1.1] }[taste];
  const B = { none: [-5, .85], some: [0, 1], more: [5, 1.3] }[bitter];
  const W = { light: .8, medium: 1, strong: 1.3 }[body];
  // الأعشاب تبقى بحرارتها، ويتغير وقتها ووزنها
  const temp = t.type === 'herbal' ? t.temp : Math.max(Math.min(t.temp, FLOOR[t.type] ?? 70), Math.min(100, t.temp + T[0] + B[0]));
  const step = t.seconds < 120 ? 5 : 15, time = Math.min(1.4, Math.max(.6, T[1] * B[1]));
  return {
    grams: Math.max(.5, Math.round(t.grams * T[2] * W * 2) / 2), ml: t.ml, temp,
    seconds: t.seconds ? Math.max(30, Math.round(t.seconds * time / step) * step) : null
  };
}

// ليش تغيرت عن المعتاد: من الأرقام نفسها
export function why(t, r, { taste, bitter }) {
  const out = [];
  if (r.temp < t.temp) out.push(`الموية أهدأ من المعتاد بـ${t.temp - r.temp} درجات: تقل المرارة ويطلع أنعم.`);
  if (r.temp > t.temp) out.push(`الموية أحر من المعتاد بـ${r.temp - t.temp} درجات: يطلع طعمه أقوى وأغنى.`);
  if (r.seconds < t.seconds) out.push('وقت النقع أقصر: تصفيه قبل ما تطلع المرارة.');
  if (r.seconds > t.seconds) out.push(bitter === 'more' ? 'وقت النقع أطول: تطلع المرارة اللي تبيها.' : 'وقت النقع أطول شوي: ياخذ راحته ويطلع طعمه.');
  if (r.grams > t.grams) out.push('الشاهي أكثر: طعم أوضح.');
  if (r.grams < t.grams) out.push('الشاهي أقل: كوب أخف.');
  if (!out.length) out.push('ذوقك هو المعتاد لهذا الشاهي، فما غيرت شي.');
  if (taste === 'sweet' && bitter === 'more') out.push('الحلو والمر عكس بعض، فحطيت لك شي بينهم.');
  if (taste === 'floral' && !isFloral(t)) out.push('هذا الشاهي مو زهري من طبيعته، والوصفة ما تضيف له طعم ورد. إذا تبي الورد واضح، أضف معه ربع جرام ورد مجفف للأكل.');
  return out;
}

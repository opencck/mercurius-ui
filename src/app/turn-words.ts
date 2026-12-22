// The words the line of a running turn shows one after another; settings.json adds to them or puts its own instead.
// spec: brief/client-app.md#слова-хода (main repository)
import type { Lang } from '../i18n.js';

const list = (words: string): readonly string[] => words.trim().split(/\s*\|\s*/);

export const TURN_WORDS: Readonly<Record<Lang, readonly string[]>> = Object.freeze({
  en: list(`Orbiting | Quicksilvering | Alloying | Amalgamating | Annealing | Aligning planets | Assembling | Balancing | Baking | Beaming |
    Blending | Braiding | Brewing | Bubbling | Calibrating | Carving | Charting | Chiseling | Coalescing | Cogitating |
    Combobulating | Composing | Computing | Conjuring | Connecting dots | Considering | Contemplating | Cooking | Crafting | Crystallizing |
    Deciphering | Deliberating | Digging | Distilling | Drafting | Dreaming up | Elaborating | Embroidering | Engraving | Etching |
    Fermenting | Fine-tuning | Finessing | Flying messages | Folding | Forging | Gathering | Germinating | Gliding | Harmonizing |
    Hatching | Honing | Humming | Hunting | Igniting | Imagining | Improvising | Incubating | Inferring | Interlacing |
    Juggling | Kindling | Kneading | Knitting | Lacing sandals | Looming | Mapping | Marinating | Melting | Mercurizing |
    Minting | Mixing | Moonwalking | Mulling | Musing | Navigating | Noodling | Orchestrating | Percolating | Piecing together |
    Plotting | Polishing | Pondering | Puzzling | Refining | Ruminating | Sailing | Sculpting | Shaping | Sifting |
    Simmering | Sketching | Smelting | Soaring | Spinning | Stargazing | Steeping | Stitching | Synthesizing | Thinking |
    Tinkering | Transmuting | Tuning | Unraveling | Untangling | Weaving | Whirring | Whisking | Winging it | Zeroing in`),
  ru: list(`Облетаю орбиту | Сплавляю | Растекаюсь ртутью | Выстраиваю планеты | Собираю | Балансирую | Выпекаю | Смешиваю | Плету | Завариваю |
    Калибрую | Вырезаю | Черчу | Вытачиваю | Мозгую | Размышляю | Сочиняю | Вычисляю | Колдую | Соединяю точки |
    Обдумываю | Созерцаю | Готовлю | Мастерю | Кристаллизую | Расшифровываю | Взвешиваю | Копаю вглубь | Дистиллирую | Набрасываю |
    Придумываю | Вышиваю | Гравирую | Настраиваю | Довожу до ума | Несу весть | Складываю | Кую | Собираю нити | Проращиваю |
    Парю | Гармонизирую | Высиживаю | Оттачиваю | Мурлычу | Выслеживаю | Разжигаю | Воображаю | Импровизирую | Вынашиваю |
    Делаю выводы | Переплетаю | Жонглирую | Замешиваю | Вяжу | Шнурую сандалии | Тку | Рисую карту | Мариную | Плавлю |
    Меркурианствую | Чеканю | Перемешиваю | Скольжу | Прокладываю курс | Дирижирую | Процеживаю | Складываю пазл | Полирую | Ломаю голову |
    Шлифую | Пережёвываю | Плыву под парусом | Леплю | Придаю форму | Просеиваю | Томлю на огне | Делаю эскиз | Выплавляю | Кружу |
    Смотрю на звёзды | Настаиваю | Сшиваю | Синтезирую | Думаю | Вожусь | Превращаю | Подкручиваю | Распутываю | Развязываю узлы |
    Навожу резкость | Взбиваю | Прицеливаюсь | Шуршу | Разгоняюсь | Ищу ключ | Перебираю варианты | Сверяюсь с картой | Листаю свитки | Чешу затылок |
    Прикидываю | Соображаю | Кумекаю | Раскладываю по полочкам | Ловлю мысль | Запускаю шестерёнки | Кипячу | Нащупываю | Смазываю крылья | Довинчиваю`),
  zh: list(`绕轨飞行 | 熔合 | 水银流转 | 排列行星 | 组装 | 权衡 | 烘焙 | 调和 | 编织 | 冲泡 |
    校准 | 雕刻 | 绘图 | 打磨 | 琢磨 | 思考 | 谱写 | 计算 | 施法 | 连点成线 |
    斟酌 | 沉思 | 烹饪 | 制作 | 结晶 | 破译 | 掂量 | 深挖 | 蒸馏 | 起草 |
    构想 | 刺绣 | 镌刻 | 调音 | 精修 | 传递消息 | 折叠 | 锻造 | 收集线索 | 发芽 |
    滑翔 | 协调 | 孵化 | 磨砺 | 哼唱 | 追踪 | 点火 | 想象 | 即兴发挥 | 酝酿 |
    推断 | 交织 | 抛接 | 揉面 | 织毛衣 | 系紧凉鞋 | 纺线 | 画地图 | 腌制 | 融化 |
    化作水星 | 铸币 | 搅拌 | 太空漫步 | 导航 | 指挥乐队 | 过滤 | 拼图 | 抛光 | 冥思苦想 |
    提炼 | 反刍 | 扬帆 | 塑形 | 捏泥人 | 筛选 | 慢炖 | 素描 | 冶炼 | 旋转 |
    观星 | 浸泡 | 缝合 | 综合 | 动脑筋 | 修修补补 | 点石成金 | 微调 | 理清头绪 | 解开绳结 |
    对焦 | 打发奶油 | 瞄准 | 翻阅卷轴 | 加速 | 寻找钥匙 | 比较方案 | 核对地图 | 挠头 | 盘算 |
    推敲 | 捕捉灵感 | 转动齿轮 | 煮沸 | 摸索 | 给翅膀上油 | 拧紧螺丝 | 展翅 | 集思 | 穿针引线`),
});

/** `append` — the words of the file go with those of the app; `replace` — instead of them */
export type SpinnerVerbs = { mode: 'append' | 'replace'; verbs: readonly string[] };

export function turnWords(lang: Lang, own: SpinnerVerbs | null): readonly string[] {
  if (own === null || own.verbs.length === 0) {
    return TURN_WORDS[lang];
  }
  return own.mode === 'replace' ? own.verbs : [...TURN_WORDS[lang], ...own.verbs];
}

/** One of the words, not the one shown now when there is another. */
export function nextWord(words: readonly string[], now: string, random: () => number = Math.random): string {
  const others = words.filter(w => w !== now);
  return others[Math.min(others.length - 1, Math.floor(random() * others.length))] ?? now;
}

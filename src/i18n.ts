// The words of the Mercurius clients in the three languages of the project. The language is English until the
// application applies the stored choice: never the language of the browser or the system.
// spec: brief/client-app.md#язык-тема-и-вид
import { ref } from 'vue';

const en = {
  signInTitle: 'Connect to your agent',
  signInHint: 'Send /app to the bot in a private chat (or run bin/desktop-code.php on the server) and paste the mdc1.… line it gives: the address comes with it.',
  signInPlaceholder: 'mdc1.…',
  server: 'Address of the agent',
  key: 'Sign-in code',
  connect: 'Connect',
  signOut: 'Sign out',
  chats: 'Chats',
  projects: 'Projects',
  privateChat: 'Private chat',
  write: 'Write a message…',
  send: 'Send',
  notSent: 'Not sent: the connection broke. Send it again.',
  refresh: 'Refresh',
  empty: 'Nothing here yet.',
  projectChatNote: 'Project chats are shown for reference; you talk to the agent in the private chat.',
  notRemembered: 'The system cannot encrypt the key, so it is not saved: you will sign in again next time.',
  'state.idle': 'Not connected',
  'state.connecting': 'Connecting…',
  'state.pending': 'Waiting for approval',
  'state.online': 'Online',
  'state.offline': 'No connection, trying again…',
  'state.refused': 'The agent refused the key. Sign in again.',
  'error.address': 'This is not an address of an agent.',
  'error.insecure': 'Use https: without it the key would travel in the clear.',
  'error.empty': 'Enter the address of the agent.',
  'error.tooOften': 'Too many requests in a short while: wait a few seconds, it will pass by itself.',
  'error.key': 'Paste the whole mdc1.… line from /app or from the server.',
  'error.code': 'This code is damaged: copy the whole line the server printed.',
  'error.unsafe': 'This system cannot keep the device key safely (no keyring), so the code would be wasted. Set up a keyring (for example GNOME Keyring or KWallet) and try again.',
  'access.own': 'yours',
  'access.full': 'all rights',
  'access.write': 'can write',
  'access.read': 'can read',
  settings: 'Settings',
  'settings.lang': 'Language',
  'settings.theme': 'Theme',
  'settings.palette': 'Console palette',
  'palette.theme': 'By theme',
  'palette.black': 'Black',
  'palette.dark': 'Dark',
  'palette.light': 'Light',
  'theme.black': 'Black',
  'theme.dark': 'Dark',
  'theme.light': 'Light',
  'view.chat': 'Chat',
  'view.console': 'Console',
  'view.switch': 'View',
  'lang.en': 'English',
  'lang.ru': 'Русский',
  'lang.zh': '中文',
  image: 'image',
  copy: 'Copy',
  copied: 'Copied',
  'code.more': '… +{n} lines',
  'code.less': 'Show less',
  'code.copyPath': 'Copy the path',
  'link.title': 'Leave the app?',
  'link.question': 'Open this address outside the app?',
  'link.open': 'Open',
  'link.cancel': 'Cancel',
};

type Words = typeof en;

const ru: Words = {
  signInTitle: 'Подключение к агенту',
  signInHint: 'Отправьте боту /app в личном чате (или запустите bin/desktop-code.php на сервере) и вставьте строку mdc1.…, которую он даст: адрес придёт вместе с ней.',
  signInPlaceholder: 'mdc1.…',
  server: 'Адрес агента',
  key: 'Код входа',
  connect: 'Подключиться',
  signOut: 'Выйти',
  chats: 'Чаты',
  projects: 'Проекты',
  privateChat: 'Личный чат',
  write: 'Напишите сообщение…',
  send: 'Отправить',
  notSent: 'Не отправлено: связь прервалась. Отправьте снова.',
  refresh: 'Обновить',
  empty: 'Пока пусто.',
  projectChatNote: 'Чаты проектов показаны для справки; с агентом вы говорите в личном чате.',
  notRemembered: 'Система не умеет шифровать ключ, поэтому он не сохранён: в следующий раз войдите снова.',
  'state.idle': 'Не подключено',
  'state.connecting': 'Подключение…',
  'state.pending': 'Ждёт одобрения',
  'state.online': 'На связи',
  'state.offline': 'Нет связи, пробую снова…',
  'state.refused': 'Агент не принял ключ. Войдите снова.',
  'error.address': 'Это не адрес агента.',
  'error.insecure': 'Нужен https: без него ключ пойдёт открытым текстом.',
  'error.empty': 'Введите адрес агента.',
  'error.tooOften': 'Слишком много запросов подряд — подождите несколько секунд, это пройдёт само.',
  'error.key': 'Вставьте всю строку mdc1.… из /app или с сервера.',
  'error.code': 'Код повреждён: скопируйте всю строку, которую напечатал сервер.',
  'error.unsafe': 'Система не может надёжно хранить ключ устройства (нет хранилища ключей), и код пропал бы зря. Настройте хранилище ключей (например, GNOME Keyring или KWallet) и попробуйте снова.',
  'access.own': 'ваш',
  'access.full': 'все права',
  'access.write': 'запись',
  'access.read': 'чтение',
  settings: 'Настройки',
  'settings.lang': 'Язык',
  'settings.theme': 'Тема',
  'settings.palette': 'Палитра консоли',
  'palette.theme': 'По теме',
  'palette.black': 'Чёрная',
  'palette.dark': 'Тёмная',
  'palette.light': 'Светлая',
  'theme.black': 'Чёрная',
  'theme.dark': 'Тёмная',
  'theme.light': 'Светлая',
  'view.chat': 'Чат',
  'view.console': 'Консоль',
  'view.switch': 'Вид',
  'lang.en': 'English',
  'lang.ru': 'Русский',
  'lang.zh': '中文',
  image: 'картинка',
  copy: 'Копировать',
  copied: 'Скопировано',
  'code.more': '… +{n} строк',
  'code.less': 'Свернуть',
  'code.copyPath': 'Скопировать путь',
  'link.title': 'Уйти из приложения?',
  'link.question': 'Открыть этот адрес вне приложения?',
  'link.open': 'Открыть',
  'link.cancel': 'Отмена',
};

const cn: Words = {
  signInTitle: '连接到你的代理',
  signInHint: '在私聊中向机器人发送 /app（或在服务器上运行 bin/desktop-code.php），然后粘贴它给出的 mdc1.… 行：地址已包含在内。',
  signInPlaceholder: 'mdc1.…',
  server: '代理地址',
  key: '登录代码',
  connect: '连接',
  signOut: '退出',
  chats: '聊天',
  projects: '项目',
  privateChat: '私聊',
  write: '输入消息…',
  send: '发送',
  notSent: '未发送：连接中断。请重新发送。',
  refresh: '刷新',
  empty: '这里还没有内容。',
  projectChatNote: '项目聊天仅供查看；与代理对话请使用私聊。',
  notRemembered: '系统无法加密密钥，因此未保存：下次需要重新登录。',
  'state.idle': '未连接',
  'state.connecting': '正在连接…',
  'state.pending': '等待批准',
  'state.online': '在线',
  'state.offline': '连接中断，正在重试…',
  'state.refused': '代理拒绝了该密钥。请重新登录。',
  'error.address': '这不是代理地址。',
  'error.insecure': '请使用 https：否则密钥将以明文传输。',
  'error.empty': '请输入代理地址。',
  'error.tooOften': '短时间内请求过多：请稍等几秒，会自行恢复。',
  'error.key': '请粘贴 /app 或服务器给出的完整 mdc1.… 行。',
  'error.code': '代码已损坏：请复制服务器打印的整行。',
  'error.unsafe': '此系统无法安全保存设备密钥（没有密钥环），代码会白白浪费。请设置密钥环（例如 GNOME Keyring 或 KWallet）后重试。',
  'access.own': '你的',
  'access.full': '全部权限',
  'access.write': '可写',
  'access.read': '只读',
  settings: '设置',
  'settings.lang': '语言',
  'settings.theme': '主题',
  'settings.palette': '控制台配色',
  'palette.theme': '跟随主题',
  'palette.black': '黑色',
  'palette.dark': '深色',
  'palette.light': '浅色',
  'theme.black': '黑色',
  'theme.dark': '深色',
  'theme.light': '浅色',
  'view.chat': '聊天',
  'view.console': '控制台',
  'view.switch': '视图',
  'lang.en': 'English',
  'lang.ru': 'Русский',
  'lang.zh': '中文',
  image: '图片',
  copy: '复制',
  copied: '已复制',
  'code.more': '… +{n} 行',
  'code.less': '收起',
  'code.copyPath': '复制路径',
  'link.title': '离开应用？',
  'link.question': '在应用外打开此地址？',
  'link.open': '打开',
  'link.cancel': '取消',
};

export type Lang = 'en' | 'ru' | 'zh';

const all: Record<Lang, Record<string, string>> = { en: { ...en }, ru: { ...ru }, zh: { ...cn } };

export const LANGS: readonly Lang[] = ['en', 'ru', 'zh'];

// reactive, so every t() in a template follows a switch of the language at once
const current = ref<Lang>('en');

export function useLang(lang: Lang): void {
  current.value = lang;
}

/** The language words are shown in now. */
export function currentLang(): Lang {
  return current.value;
}

/** Words of an application on top of the shared ones: the desktop client and the web app add their own. */
export function addWords(words: Partial<Record<Lang, Record<string, string>>>): void {
  for (const lang of ['en', 'ru', 'zh'] as const) {
    Object.assign(all[lang], words[lang] ?? {});
  }
}

export type WordKey = keyof Words;

/** A word in the current language; the key itself when there is none, so a missing word shows and is noticed. */
export function t(key: string): string {
  return all[current.value][key] ?? all.en[key] ?? key;
}

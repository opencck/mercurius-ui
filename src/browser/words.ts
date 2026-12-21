// The words of the list of browser tabs in the three languages.
// spec: brief/client-app.md#задания-и-службы-в-приложении (main repository)
import { addWords } from '../i18n.js';

addWords({
  en: {
    'browserTabs.title': 'Browser',
    'browserTabs.none': 'No open tabs in the browser of this context.',
    'browserTabs.loading': 'Reading the tabs…',
    'browserTabs.holder': 'holder',
    'browserTabs.handoff': 'waits for a person',
    'browserTabs.idle': 'idle',
    'browserTabs.min': 'min',
    'browserTabs.act.close': 'Close',
    'browserTabs.act.release': 'Release',
  },
  ru: {
    'browserTabs.title': 'Браузер',
    'browserTabs.none': 'В браузере этого контекста нет открытых вкладок.',
    'browserTabs.loading': 'Читаю вкладки…',
    'browserTabs.holder': 'хозяин',
    'browserTabs.handoff': 'ждёт человека',
    'browserTabs.idle': 'без дела',
    'browserTabs.min': 'мин',
    'browserTabs.act.close': 'Закрыть',
    'browserTabs.act.release': 'Отпустить',
  },
  zh: {
    'browserTabs.title': '浏览器',
    'browserTabs.none': '此上下文的浏览器中没有打开的标签页。',
    'browserTabs.loading': '正在读取标签页…',
    'browserTabs.holder': '持有者',
    'browserTabs.handoff': '等待人工',
    'browserTabs.idle': '闲置',
    'browserTabs.min': '分钟',
    'browserTabs.act.close': '关闭',
    'browserTabs.act.release': '释放',
  },
});

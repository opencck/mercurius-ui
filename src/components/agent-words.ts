// The words of the agents of a device, in the three languages.
// spec: brief/client-app.md#язык-тема-и-вид (main repository)
import { addWords } from '../i18n.js';

addWords({
  en: { 'agents.add': 'Add an agent', 'agents.forget': 'Forget this agent on this device', 'agents.forgetAction': 'Forget', 'agents.none': 'No agent', 'agents.leaveText': 'The connection to «{name}», the drafts and the saved copies of its chats will be removed from this device. The chats stay with the agent. To come back you will have to sign in again.' },
  ru: { 'agents.add': 'Добавить агента', 'agents.forget': 'Забыть этого агента на этом устройстве', 'agents.forgetAction': 'Забыть', 'agents.none': 'Нет агента', 'agents.leaveText': 'С этого устройства удалятся подключение к агенту «{name}», черновики и сохранённые копии его чатов. Сами чаты останутся у агента. Чтобы вернуться, нужно будет войти заново.' },
  zh: { 'agents.add': '添加代理', 'agents.forget': '在此设备上忘记此代理', 'agents.forgetAction': '忘记', 'agents.none': '没有代理', 'agents.leaveText': '与代理「{name}」的连接、草稿以及其聊天的本地副本将从此设备上删除。聊天本身仍保留在代理处。要返回，需要重新登录。' },
});

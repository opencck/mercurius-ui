// The words of the agents of a device, in the three languages.
// spec: brief/client-app.md#язык-тема-и-вид (main repository)
import { addWords } from '../i18n.js';

addWords({
  en: { 'agents.add': 'Add an agent', 'agents.forget': 'Forget this agent on this device', 'agents.none': 'No agent' },
  ru: { 'agents.add': 'Добавить агента', 'agents.forget': 'Забыть этого агента на этом устройстве', 'agents.none': 'Нет агента' },
  zh: { 'agents.add': '添加代理', 'agents.forget': '在此设备上忘记此代理', 'agents.none': '没有代理' },
});

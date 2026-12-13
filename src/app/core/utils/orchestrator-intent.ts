/**
 * Задача для команды или вопрос к Orchestrator — те же правила, что на бэкенде
 * (app/services/orchestrator_chat.py). В режиме браузера Orchestrator отвечает справкой ORCHESTRATOR_ABOUT.
 */
const TASK_WORDS =
  /(провер|подключ|улучш|загруз|построй|собер|посчит|обуч|сравни|найди|исправ|добав|создай|сделай|витрин|таблиц|датасет|данн|источник|пайплайн|etl|модел|признак|метрик|качеств|пропуск|дубл|аномал|клик|показ|rtb|конверс|ctr|auc|csv|parquet|sql|колонк|столб|выгрузк)/i;
const CHAT_PHRASES =
  /^\s*(привет|здравствуй|добрый|хай|hello|hi|кто ты|ты кто|что ты|что умеешь|что ты умеешь|как (ты )?работа|как пользоват|помоги|помощь|help|спасибо|ок|окей|понятно|как дела|зачем|что такое trinity|что за|расскажи о себе)/i;

export const ORCHESTRATOR_ABOUT =
  'Я Orchestrator TRINITY. Принимаю задачи по данным и передаю их агентам команды: Analyst проверяет качество ' +
  'данных (пропуски, дубли, аномалии), Data Engineer подключает новые источники и витрины, ML Engineer улучшает ' +
  'модели и сравнивает их с базовой метрикой. Агент пишет план и код, запускает тесты и сдаёт отчёт, а вы ' +
  'принимаете работу или возвращаете на доработку. Напишите задачу, например: «Проверь качество таблицы кликов».';

export function orchestratorIntent(text: string): 'task' | 'chat' {
  const t = text.trim();
  if (!t) return 'chat';
  if (CHAT_PHRASES.test(t) && !TASK_WORDS.test(t)) return 'chat';
  if (TASK_WORDS.test(t)) return 'task';
  const words = t.match(/[\p{L}\p{N}_]+/gu) ?? [];
  return words.length <= 4 || t.endsWith('?') ? 'chat' : 'task';
}

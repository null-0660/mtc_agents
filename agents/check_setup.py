"""Проверка подключения агентов к доске, базе знаний и ML-проекту (без нейросети).

Запуск: python check_setup.py
Для каждой задачи с доски показывает: метку, есть ли текст, есть ли автотесты,
и для ML-задач — что после подготовки рабочей папки тесты падают на заготовках
(значит, готового решения в папке нет и агенту есть что делать).
"""
import tools
import team

print(team.sync())
print("Поиск в базе знаний ('rtb_requests clearing_price'):",
      tools.search_kb("rtb_requests clearing_price").splitlines()[0])
print()
for n in range(1, 16):
    try:
        t = tools.get_task(str(n))
        ws = team.prepare_workspace(t)
        line = (f"#{n:<2} метка={t['label']!s:<7} текст={len(t['description']):>4} симв. "
                f"автотесты={'да' if tools.has_tests() else 'НЕТ'}")
        if t["label"] == "ml":
            r = tools.run_tests()
            line += f" | тесты на заготовках: {'прошли (ПЛОХО)' if r['passed'] else 'падают'}" \
                    f", NotImplementedError: {r['output'].count('NotImplementedError')}"
        print(line, "|", ws)
    except Exception as e:
        print(f"#{n} ОШИБКА: {e}")

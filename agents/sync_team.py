"""Скачать базу знаний (ветка docs) и ML-проект (ветка ML) с GitHub в sandbox/team/.

Запуск: python sync_team.py
Запускай заново, когда команда обновила базу знаний или ML-проект.
"""
import team

print(team.sync())

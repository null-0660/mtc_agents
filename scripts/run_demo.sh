#!/usr/bin/env bash
set -euo pipefail

# Запускать из корневой папки проекта после установки requirements.txt.
export PYTHONPATH=src

printf '\n=== 1. Автоматические тесты ===\n'
python -m pytest -v

printf '\n=== 2. Генерация данных ===\n'
python -m mts_ml.cli generate --output data/generated --users 1500 --ads 120 --impressions 12000 --seed 42

printf '\n=== 3. Проверка таблиц ===\n'
python -m mts_ml.cli validate --data data/generated

printf '\n=== 4. Обучение baseline CTR-модели ===\n'
python -m mts_ml.cli train --data data/generated --artifacts artifacts

printf '\n=== 5. Сравнение базовых и дополнительных признаков ===\n'
python -m mts_ml.cli compare-features --data data/generated --output results/feature_comparison.json

printf '\n=== 6. Демонстрация обнаружения сдвига данных ===\n'
python -m mts_ml.cli drift --reference examples/drift_reference.csv --current examples/drift_current_shifted.csv --columns age,bid_cpm,device_type,region --threshold 0.20 --output results/drift_example_report.json

printf '\n=== 7. Проверка качества по типам устройств ===\n'
python -m mts_ml.cli segments --data data/generated --artifacts artifacts --group-by device_type --min-group-size 30 --output results/segment_report_device_type.json

printf '\nДемонстрация завершена. Отчёты и артефакты сохранены в results/ и artifacts/.\n'

import os
from dotenv import load_dotenv
from openai import OpenAI

load_dotenv()
print("Модель в .env:", os.getenv("LLM_MODEL"))
client = OpenAI(base_url=os.getenv("LLM_BASE_URL"), api_key=os.getenv("LLM_API_KEY"), max_retries=0, timeout=60)
tools = [{"type": "function", "function": {"name": "read_file", "description": "Прочитать файл",
          "parameters": {"type": "object", "properties": {"path": {"type": "string"}}, "required": ["path"]}}}]

for model in ["gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-3.6-flash"]:
    for use_tools in (False, True):
        try:
            r = client.chat.completions.create(model=model, tools=tools if use_tools else None,
                messages=[{"role": "user", "content": "Прочитай файл data.csv"}])
            m = r.choices[0].message
            print(f"{model} | инструменты={use_tools}: РАБОТАЕТ ->", m.tool_calls or m.content)
        except Exception as e:
            print(f"{model} | инструменты={use_tools}: ОШИБКА -> {e}")
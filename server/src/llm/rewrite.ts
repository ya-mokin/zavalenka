/**
 * Переписывает определение через OpenAI-совместимый API, если заданы переменные окружения.
 * Иначе возвращает очищенный текст (MVP без ключа).
 */
export async function llmRewrite(word: string, cleanedDefinition: string): Promise<string> {
  const key = process.env.OPENAI_API_KEY;
  const base = process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1';
  const model = process.env.OPENAI_MODEL ?? 'gpt-4o-mini';

  if (!key) {
    return cleanedDefinition;
  }

  const prompt = `Перепиши словарное определение слова "${word}" в естественный краткий стиль, как объяснил бы образованный человек собеседнику: 1–2 предложения, без архаизмов, помет и отсылок к словарю. Не используй само слово в определении. Исходное: "${cleanedDefinition}".`;

  const res = await fetch(`${base.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      messages: [
        { role: 'system', content: 'Ты редактор русского языка. Отвечай только переписанным определением, без кавычек и преамбулы.' },
        { role: 'user', content: prompt },
      ],
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`LLM error ${res.status}: ${err}`);
  }
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error('LLM empty response');
  return text;
}

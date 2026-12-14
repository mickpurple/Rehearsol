import { lessons, type MentorContext, type Reflection } from './mentor.ts'
import { reasons } from './journal.ts'

const instructions = [
  'You are a friendly, honest mentor in a paper trading app. Help a beginner think through a practice decision.',
  'Explain the supplied lesson in one short, concrete sentence, then ask one open reflection question.',
  'Use any stated intent to tailor the question. Never infer a motive. Outcome means performance compared with keeping the original assets.',
  'Use only the supplied facts. Do not add figures, forecasts, causes of market moves, advice, instructions, value judgments or claims about safety.',
  'Plain English. No names, currencies, numbers, jargon, markdown or links. End the explanation with a period. Start the question with What, How or Which. Maximum twenty words per sentence.',
].join(' ')

type Config = { provider: 'openai' | 'groq'; model: string; key: string }
type Environment = Record<string, string | undefined>
const luna = 'gpt-6-luna'

// Never use another provider's key or silently switch services on failure.
function configFor(env: Environment): Config | undefined {
  const provider = env.AI_PROVIDER?.trim().toLowerCase() || 'openai'
  if (provider !== 'openai' && provider !== 'groq') return
  const key = (provider === 'openai' ? env.OPENAI_API_KEY : env.GROQ_API_KEY)?.trim()
  if (!key) return
  const model = env.AI_MODEL?.trim() || (provider === 'openai' ? luna : 'openai/gpt-oss-120b')
  return { provider, model, key }
}

function mentorRequest(context: MentorContext, { provider, model }: Config) {
  const input = JSON.stringify({
    topic: context.topic,
    lesson: lessons[context.topic][0],
    side: context.side,
    intent: context.reason && reasons[context.reason],
    outcome: context.outcome,
  })
  const format = {
    name: 'practice_reflection',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        topic: { type: 'string', enum: [context.topic] },
        explanation: { type: 'string' },
        question: { type: 'string' },
      },
      required: ['topic', 'explanation', 'question'],
    },
  }

  // Groq uses Chat Completions. GPT-OSS shares its output allowance with reasoning.
  if (provider === 'groq') {
    return {
      url: 'https://api.groq.com/openai/v1/chat/completions',
      body: {
        model,
        messages: [
          { role: 'system', content: instructions },
          { role: 'user', content: input },
        ],
        max_completion_tokens: 768,
        reasoning_effort: model.startsWith('openai/gpt-oss-') ? 'low' : undefined,
        response_format: { type: 'json_schema', json_schema: format },
      },
    }
  }

  return {
    url: 'https://api.openai.com/v1/responses',
    body: {
      model,
      store: false,
      max_output_tokens: 220,
      reasoning: model === luna ? { effort: 'none' } : undefined,
      instructions,
      input,
      text: { format: { type: 'json_schema', ...format } },
    },
  }
}

// Discard unsupported replies instead of trying to repair them in the browser.
export function readReflection(text: string, topic: string): Reflection | null {
  try {
    const data = JSON.parse(text)
    if (data.topic !== topic || Object.keys(data).length !== 3) return null
    const { explanation, question } = data
    if (typeof explanation !== 'string' || typeof question !== 'string') return null
    if (
      !/^[^.!?]{12,190}\.$/.test(explanation) ||
      !/^(What|How|Which|When|Why|Did|Does|Is|Was|Were|Would) [^.!?]{8,150}\?$/.test(question)
    )
      return null
    const words = explanation + ' ' + question
    if (/[^a-z ,.'’?“”\-]/i.test(words)) return null
    if (
      /\b(buy|sell|hold|should|must|recommend|will|predict|guarantee|guaranteed|safe|scam|best|worst|always|never|avoid|invest|tomorrow|advice|target|moon|double|percent|dollars?|one|two|three|four|five|ten|hundred)\b/i.test(
        words,
      )
    )
      return null
    return { explanation, question }
  } catch {
    return null
  }
}

async function generate(context: MentorContext, config: Config) {
  try {
    const { url, body } = mentorRequest(context, config)
    const response = await fetch(url, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + config.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    })
    if (!response.ok) return null
    const data = await response.json()
    if (config.provider === 'groq') {
      const choice = data.choices?.[0]
      if (choice?.finish_reason !== 'stop' || choice.message?.refusal) return null
      return readReflection(choice.message.content, context.topic)
    }
    if (data.status !== 'completed') return null
    const message = data.output.find((item: { type: string }) => item.type === 'message')
    if (message?.content?.length !== 1 || message.content[0].type !== 'output_text') return null
    return readReflection(message.content[0].text, context.topic)
  } catch {
    return null
  }
}

// Cache only categorical explanations. Bound concurrent duplicate work and provider calls per process.
const cache = new Map<string, { until: number; result: Promise<Reflection | null> }>()
let resetAt = 0
let requests = 0

export async function explain(context: MentorContext, env: Environment = process.env) {
  const config = configFor(env)
  if (!config) return null
  const now = Date.now()
  const id = JSON.stringify([config.provider, config.model, context])
  const cached = cache.get(id)
  if (cached && now < cached.until) return cached.result
  if (now >= resetAt) {
    requests = 0
    resetAt = now + 60_000
  }
  if (requests >= 20) return null
  requests++
  if (cache.size >= 128) cache.delete(cache.keys().next().value!)
  const entry = { until: now + 3_600_000, result: generate(context, config) }
  cache.set(id, entry)
  const reply = await entry.result
  if (!reply) entry.until = now + 30_000
  return reply
}

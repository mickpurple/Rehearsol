import { quota } from './quota.ts'
import { mentorStage, reflectionFor, type MentorContext, type Reflection } from './mentor.ts'
import { reasons } from './journal.ts'

const instructions = [
  'You are a friendly, honest mentor in a paper trading app. Help a beginner think through a practice decision.',
  'Write one concrete sentence explaining the lesson and one open question about the same decision. Start directly with the idea. Omit filler such as “This matters because”.',
  'Follow the example question closely. Keep its focus, tense and scope. Use the stated intent, without assuming success, a profit or a motive.',
  'Pending means the trade has yet to happen. Completed refers to a single trade, including any price checks on that same trade. Only history describes a group of trades.',
  'Ahead or behind compares with keeping the original assets. It says nothing about profit or loss.',
  'Use only the supplied facts. Do not add figures, forecasts, causes of market moves, advice, instructions, value judgments or claims about safety.',
  'Use plain English. No names, currencies, numbers, jargon, markdown or links. Use purchase, sale or keeping instead of buy, sell or hold. End the explanation with a period. Start the question with What, How or Which. Aim for twelve words per sentence, twenty at most.',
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
  const { explanation, question } = reflectionFor(context)
  const input = JSON.stringify({
    topic: context.topic,
    lesson: explanation,
    question,
    stage: mentorStage(context),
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

// These are wording filters, not a substitute for calculating facts locally.
const unsupported = [
  /\b(buy|sell|hold|should|must|recommend|will|predict|guarantees?|guaranteed|safe|scam|best|worst|always|never|avoid|invest|tomorrow|advice|target|moon|double)\b/i,
  /\b(obviously|mistake|foolish|smart|wrong|reckless|failed|failure|certainly|definitely|risk-free|sure thing|you need to|you have to|you ought to)\b/i,
  /\b(percent|dollars?|USD|USDC|SOL|BTC|ETH|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\w+teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million)\b/i,
]

// Discard unsupported replies instead of trying to repair them in the browser.
export function readReflection(
  text: string,
  topic: string,
  stage?: ReturnType<typeof mentorStage>,
): Reflection | null {
  try {
    const data = JSON.parse(text)
    if (data.topic !== topic || Object.keys(data).length !== 3) return null
    const { explanation, question } = data
    if (typeof explanation !== 'string' || typeof question !== 'string') return null
    if (
      !/^[^.!?]{12,190}\.$/.test(explanation) ||
      !/^(What|How|Which) [^.!?]{8,150}\?$/.test(question) ||
      [explanation, question].some((line) => line.split(/\s+/).length > 20)
    )
      return null
    const words = explanation + ' ' + question
    if (/[^a-z ,.'’?“”\-]/i.test(words)) return null
    if (unsupported.some((pattern) => pattern.test(words))) return null
    if (
      /^(try|take|cut|add|reduce|increase|move|keep|wait|exit|consider|stop|put|switch|use)\b/i.test(
        explanation,
      )
    )
      return null
    if (
      stage === 'pending' &&
      /\b(you (made|bought|sold|paid|spent|received|traded)|did you (learn|spend|receive))\b/i.test(
        words,
      )
    )
      return null
    // The model knows the intent, but never the size of the order.
    if (/\b(selling|buying|sold|bought) (a )?(smaller|larger|more|less|all)\b/i.test(words))
      return null
    if (
      topic === 'timing' &&
      /\b(each (trade|purchase|sale)|purchases|sales|these trades)\b/i.test(words)
    )
      return null
    return { explanation, question }
  } catch {
    return null
  }
}

async function generate(context: MentorContext, config: Config, env: Environment) {
  try {
    await quota.reserve('mentor', env)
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
      return readReflection(choice.message.content, context.topic, mentorStage(context))
    }
    if (data.status !== 'completed') return null
    const message = data.output.find((item: { type: string }) => item.type === 'message')
    if (message?.content?.length !== 1 || message.content[0].type !== 'output_text') return null
    return readReflection(message.content[0].text, context.topic, mentorStage(context))
  } catch {
    return null
  }
}

// Cache only categorical explanations. Bound concurrent duplicate work and provider calls per process.
const cache = new Map<string, { until: number; result: Promise<Reflection | null> }>()

export async function explain(context: MentorContext, env: Environment = process.env) {
  const config = configFor(env)
  if (!config) return null
  const now = Date.now()
  const id = JSON.stringify([config.provider, config.model, context])
  const cached = cache.get(id)
  if (cached && now < cached.until) return cached.result
  if (cache.size >= 128) cache.delete(cache.keys().next().value!)
  const entry = { until: now + 3_600_000, result: generate(context, config, env) }
  cache.set(id, entry)
  const reply = await entry.result
  if (!reply) entry.until = now + 30_000
  return reply
}

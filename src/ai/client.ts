import type Anthropic from '@anthropic-ai/sdk'

// The only file that talks to the network. Call it only from a button the user pressed.
export type AiProblem = 'no-key' | 'bad-key' | 'no-credit' | 'busy' | 'offline' | 'refused' | 'too-long' | 'cancelled' | 'failed'
export class AiError extends Error {
  constructor(public problem: AiProblem) { super(problem) }
}
export interface AiSettings { apiKey: string; model: Anthropic.Model }

export async function askClaude(settings: AiSettings, request: { system: string; text: string; schema: Record<string, unknown> }, signal?: AbortSignal): Promise<unknown> {
  if (!settings.apiKey) throw new AiError('no-key')
  const { default: Anthropic } = await import('@anthropic-ai/sdk').catch(() => { throw new AiError('offline') })
  try {
    // The key belongs to the user and never leaves their own browser except to Anthropic.
    const client = new Anthropic({ apiKey: settings.apiKey, baseURL: 'https://api.anthropic.com', dangerouslyAllowBrowser: true })
    const reply = await client.beta.messages.stream({
      model: settings.model,
      max_tokens: 32000,
      system: request.system,
      messages: [{ role: 'user', content: request.text }],
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: request.schema } },
      // If a safety filter wrongly declines the text, Anthropic retries it on another Claude model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    }, { signal }).finalMessage()
    if (reply.stop_reason === 'refusal') throw new AiError('refused')
    if (reply.stop_reason === 'max_tokens') throw new AiError('too-long')
    return JSON.parse(reply.content.map((b) => (b.type === 'text' ? b.text : '')).join(''))
  } catch (e) {
    if (e instanceof AiError) throw e
    if (e instanceof Anthropic.APIUserAbortError) throw new AiError('cancelled')
    if (e instanceof Anthropic.APIConnectionError) throw new AiError('offline')
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new AiError('bad-key')
    if (e instanceof Anthropic.RateLimitError || e instanceof Anthropic.InternalServerError) throw new AiError('busy')
    if (e instanceof Anthropic.APIError && (e.status === 402 || /credit balance/i.test(e.message))) throw new AiError('no-credit')
    throw new AiError('failed')
  }
}

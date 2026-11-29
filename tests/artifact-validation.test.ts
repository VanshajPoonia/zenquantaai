import { describe, expect, it } from 'vitest'
import {
  MAX_ARTIFACT_CONTENT_LENGTH,
  MAX_ARTIFACT_TITLE_LENGTH,
  normalizeArtifactInput,
  normalizeArtifactPatch,
} from '@/lib/artifacts/validation'

const base = { sourceType: 'manual', artifactType: 'document' }

describe('artifact length limits', () => {
  it('shortens a long title instead of rejecting it', () => {
    const result = normalizeArtifactInput({
      ...base,
      title: 'a'.repeat(MAX_ARTIFACT_TITLE_LENGTH + 50),
      content: 'hello',
    })

    expect(result.ok).toBe(true)
    if (result.ok) expect(result.input.title).toHaveLength(MAX_ARTIFACT_TITLE_LENGTH)
  })

  it('rejects content over the limit on create and on patch', () => {
    const content = 'a'.repeat(MAX_ARTIFACT_CONTENT_LENGTH + 1)

    expect(normalizeArtifactInput({ ...base, title: 'T', content }).ok).toBe(false)
    expect(normalizeArtifactPatch({ content }).ok).toBe(false)
  })

  it('accepts content at the limit', () => {
    const content = 'a'.repeat(MAX_ARTIFACT_CONTENT_LENGTH)

    expect(normalizeArtifactInput({ ...base, title: 'T', content }).ok).toBe(true)
  })
})

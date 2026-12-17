import { describe, expect, it } from 'vitest'
import { PLAN_CONFIGS } from '@/lib/config/pricing'
import { HOME_DESCRIPTION, cliStructuredData, workspaceStructuredData } from '@/lib/seo/structured-data'

function organization() {
  const node = workspaceStructuredData()['@graph'].find((entry) => entry['@type'] === 'Organization')
  if (!node) throw new Error('No Organization in the workspace graph')
  return node
}

function webApplication() {
  const node = workspaceStructuredData()['@graph'].find((entry) => entry['@type'] === 'WebApplication')
  if (!node || !('offers' in node)) throw new Error('No WebApplication in the workspace graph')
  return node
}

describe('structured data', () => {
  it('lists one offer per plan with the configured price', () => {
    const plans = Object.values(PLAN_CONFIGS)
    const offers = webApplication().offers
    expect(offers).toHaveLength(plans.length)
    plans.forEach((plan, index) => expect(offers[index].price).toBe(plan.priceUsd.toFixed(2)))
    expect(offers.map((offer) => offer.name)).toEqual(['Free', 'Basic', 'Pro', 'Ultra', 'Prime'])
  })

  it('keeps the home description within 160 characters', () => {
    expect(HOME_DESCRIPTION.length).toBeGreaterThan(0)
    expect(HOME_DESCRIPTION.length).toBeLessThanOrEqual(160)
  })

  it('never claims ratings or reviews', () => {
    const json = JSON.stringify([workspaceStructuredData(), cliStructuredData()])
    expect(json).not.toContain('AggregateRating')
    expect(json).not.toContain('"Review"')
  })

  it('points both publishers at the one Organization', () => {
    const orgId = organization()['@id']
    expect(orgId).toBeTruthy()
    expect(webApplication().publisher['@id']).toBe(orgId)
    expect(cliStructuredData().publisher['@id']).toBe(orgId)
  })
})

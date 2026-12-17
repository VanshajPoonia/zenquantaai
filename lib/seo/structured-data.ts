import { PLAN_CONFIGS } from '@/lib/config/pricing'
import { SUPPORT_EMAIL } from '@/lib/config/contact'
import { SITE_URL } from '@/lib/config/site'

const ORG_ID = `${SITE_URL}/#organization`
const APP_ID = `${SITE_URL}/#app`

const tierName = (tier: string) => tier.charAt(0).toUpperCase() + tier.slice(1)

export const HOME_DESCRIPTION =
  'A premium AI workspace with six assistants, Nova, Velora, Axiom, Forge, Pulse and Prism, for general work, writing, reasoning, coding, research and images.'

const organization = {
  '@type': 'Organization',
  '@id': ORG_ID,
  name: 'Zenquanta AI',
  url: `${SITE_URL}/`,
  email: SUPPORT_EMAIL,
}

export function workspaceStructuredData() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization,
      {
        '@type': 'WebApplication',
        '@id': APP_ID,
        name: 'Zenquanta AI',
        url: `${SITE_URL}/`,
        description: HOME_DESCRIPTION,
        applicationCategory: 'BusinessApplication',
        featureList: ['Nova', 'Velora', 'Axiom', 'Forge', 'Pulse', 'Prism'],
        offers: Object.values(PLAN_CONFIGS).map((plan) => ({
          '@type': 'Offer',
          name: tierName(plan.tier),
          price: plan.priceUsd.toFixed(2),
          priceCurrency: 'USD',
          description: 'Per month, switched on by an admin',
          url: `${SITE_URL}/pricing`,
        })),
        publisher: { '@id': ORG_ID },
      },
    ],
  }
}

export function cliStructuredData() {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    '@id': `${SITE_URL}/docs/cli#zq`,
    name: 'zq',
    url: `${SITE_URL}/docs/cli`,
    description: "Zenquanta AI's coding agent for your terminal. It reads, edits and runs code in your project.",
    applicationCategory: 'DeveloperApplication',
    softwareRequirements: 'Node.js 22.19 or newer',
    isPartOf: { '@id': APP_ID },
    publisher: { '@id': ORG_ID },
  }
}

export function jsonLdHtml(data: object) {
  return { __html: JSON.stringify(data).replace(/</g, '\\u003c') }
}

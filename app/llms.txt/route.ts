import { ASSISTANT_FAMILY_COPY, ASSISTANT_PUBLIC_PAGES, PLAN_CONFIGS } from '@/lib/config'
import { SUPPORT_EMAIL } from '@/lib/config/contact'
import { ZQ_RELEASED } from '@/lib/config/features'
import { SITE_URL } from '@/lib/config/site'
import { HOME_DESCRIPTION } from '@/lib/seo/structured-data'

export const dynamic = 'force-static'

const tierName = (tier: string) => tier.charAt(0).toUpperCase() + tier.slice(1)

export function GET() {
  const plans = Object.values(PLAN_CONFIGS)
  const lines = [
    '# Zenquanta AI',
    '',
    `> ${HOME_DESCRIPTION}`,
    '',
    '## Assistants',
    '',
    ...Object.values(ASSISTANT_PUBLIC_PAGES).map(
      (page) => `- [${ASSISTANT_FAMILY_COPY[page.family].shortName}](${SITE_URL}/${page.slug}): ${page.positioning}`,
    ),
    '',
    '## Plans',
    '',
    ...plans.map(
      (plan) => `- ${tierName(plan.tier)}: $${plan.priceUsd} per month, ${plan.dailyMessageLimit} messages and ${plan.maxImagesPerDay} images a day`,
    ),
    '- Every account starts on Free. Paid plans are requested in the app and switched on by an admin.',
    `- [Plans](${SITE_URL}/pricing)`,
    '',
    ...(ZQ_RELEASED
      ? [
          '## zq in your terminal',
          '',
          `- [zq docs](${SITE_URL}/docs/cli): install with \`npm install -g zenquanta\`, then run \`zq login\`. Needs Node.js 22.19 or newer.`,
          '',
        ]
      : []),
    '## Contact',
    '',
    `- ${SUPPORT_EMAIL}`,
    `- [Privacy](${SITE_URL}/privacy)`,
    `- [Terms](${SITE_URL}/terms)`,
  ]
  return new Response(`${lines.join('\n')}\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}

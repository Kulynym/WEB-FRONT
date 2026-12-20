'use client';
// The public storefront. Also rendered inside the dashboard's live phone preview (preview=true:
// no checkout, no analytics, links inert) so sellers see exactly what buyers see.
import type { PublicPage } from '@silteme/api-client';
import { ShoppingBag } from 'lucide-react';
import Image from 'next/image';
import { LangSwitch, useT } from '@/components/locale';
import { EmptyState } from '@/components/ui/empty-state';
import { cn, safeHttpsUrl, themeOf, themeStyle } from '@/lib/utils';
import { waLink } from '@/lib/whatsapp';
import { InstagramIcon, TelegramIcon, WhatsAppIcon } from './BrandIcons';
import { LeadForm } from './LeadForm';
import { ProductCard } from './ProductCard';

type Props = {
  page: PublicPage;
  preview?: boolean;
  className?: string;
  /** Optional wide banner photo, shown behind the top of the page on wide screens. */
  cover?: string;
};

function Socials({ page, preview }: { page: PublicPage; preview: boolean }) {
  const c = page.contacts ?? {};
  const items = [
    c.instagram_username && {
      href: `https://instagram.com/${encodeURIComponent(c.instagram_username)}`,
      label: 'Instagram',
      Icon: InstagramIcon,
    },
    c.telegram_username && {
      href: `https://t.me/${encodeURIComponent(c.telegram_username)}`,
      label: 'Telegram',
      Icon: TelegramIcon,
    },
    c.whatsapp_phone && { href: waLink(c.whatsapp_phone), label: 'WhatsApp', Icon: WhatsAppIcon },
  ].filter(Boolean) as { href: string; label: string; Icon: typeof InstagramIcon }[];
  if (!items.length) return null;
  return (
    <nav aria-label="social" className="flex justify-center gap-2">
      {items.map(({ href, label, Icon }) => (
        <a
          key={label}
          href={preview ? undefined : href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={label}
          data-track="contact_click"
          className="grid size-12 place-items-center rounded-full border border-border bg-surface text-fg transition-colors hover:bg-subtle"
        >
          <Icon className="size-5" />
        </a>
      ))}
    </nav>
  );
}

function Header({ page, preview }: { page: PublicPage; preview: boolean }) {
  const avatar = safeHttpsUrl(page.avatar_url);
  const initials = page.title.trim().slice(0, 1).toUpperCase() || 'S';
  return (
    <header className="flex flex-col items-center gap-3 text-center">
      <div className="relative size-24 overflow-hidden rounded-full border border-border bg-subtle">
        {avatar ? (
          <Image src={avatar} alt="" fill sizes="96px" unoptimized className="object-cover" priority />
        ) : (
          <span className="grid size-full place-items-center text-3xl font-semibold text-muted">
            {initials}
          </span>
        )}
      </div>
      <div className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight">{page.title}</h1>
        {page.bio && (
          <p className="mx-auto max-w-[34ch] text-[15px] leading-relaxed text-muted">{page.bio}</p>
        )}
      </div>
      <Socials page={page} preview={preview} />
    </header>
  );
}

export function Storefront({ page, preview = false, className, cover }: Props) {
  const { t } = useT();
  const links = page.links.map((l) => ({ ...l, url: safeHttpsUrl(l.url) })).filter((l) => l.url);
  const productList =
    page.products.length === 0 ? (
      <EmptyState icon={ShoppingBag} title={t('storeEmptyTitle')} text={t('storeEmptyText')} />
    ) : (
      <div className="grid gap-3 @3xl:grid-cols-2 @3xl:gap-4">
        {page.products.map((p) => (
          <ProductCard key={p.id} product={p} page={page} preview={preview} />
        ))}
      </div>
    );
  return (
    // Container queries (not viewport breakpoints): the same component renders as a phone page inside
    // the dashboard preview and as a two-column storefront on a wide screen.
    <div
      data-theme={themeOf(page.theme?.preset)}
      style={themeStyle(page)}
      className={cn('@container bg-bg text-fg', preview ? 'min-h-full' : 'min-h-dvh', className)}
    >
      {cover ? (
        <div
          aria-hidden
          className="pointer-events-none relative hidden h-72 w-full overflow-hidden @3xl:block"
        >
          <Image src={cover} alt="" fill sizes="100vw" unoptimized priority className="object-cover" />
          <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-black/10 to-bg" />
        </div>
      ) : (
        <div
          aria-hidden
          className="pointer-events-none hidden h-48 w-full bg-[linear-gradient(135deg,var(--accent),transparent_85%)] opacity-15 @3xl:block"
        />
      )}
      <main className="mx-auto grid w-full max-w-[480px] gap-6 px-4 pb-10 pt-4 @3xl:-mt-40 @3xl:relative @3xl:max-w-6xl @3xl:grid-cols-[340px_minmax(0,1fr)] @3xl:items-start @3xl:gap-10 @3xl:px-8 @5xl:grid-cols-[380px_minmax(0,1fr)]">
        <aside className="flex flex-col gap-6 @3xl:sticky @3xl:top-[calc(var(--sticky-offset,0px)+1.5rem)] @3xl:rounded-[28px] @3xl:border @3xl:border-border @3xl:bg-surface @3xl:p-7 @3xl:shadow-sm">
          {/* In the dashboard preview the seller's own switch controls the language. */}
          {!preview && (
            <div className="flex min-h-10 justify-end">
              <LangSwitch />
            </div>
          )}
          <Header page={page} preview={preview} />

          {links.length > 0 && (
            <section aria-label="links" className="flex flex-col gap-3">
              {links.map((l) => (
                <a
                  key={l.id}
                  href={preview ? undefined : (l.url ?? undefined)}
                  target="_blank"
                  rel="noopener nofollow noreferrer"
                  data-track="link_click"
                  data-target={l.id}
                  className="flex min-h-14 items-center justify-center rounded-2xl border border-border bg-surface px-4 text-center text-[15px] font-semibold transition-colors hover:bg-subtle"
                >
                  {l.title}
                </a>
              ))}
            </section>
          )}
        </aside>

        <div className="flex flex-col gap-6 @3xl:pt-14">
          <section aria-label="products">{productList}</section>

          {page.lead_magnet?.title && (
            <LeadForm
              handle={page.handle}
              title={page.lead_magnet.title}
              collect={page.lead_magnet.collect}
              preview={preview}
            />
          )}

          {/* Rendered once on every layout: buyers (and the e2e badge check) see exactly one. */}
          {page.show_badge && (
            <footer className="pt-2 text-center">
              <Badge page={page} preview={preview} label={t('madeWith')} />
            </footer>
          )}
        </div>
      </main>
    </div>
  );
}

function Badge({ page, preview, label }: { page: PublicPage; preview: boolean; label: string }) {
  return (
    <a
      href={preview ? undefined : `/?ref=${page.handle}&utm_source=badge`}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-muted hover:text-fg"
    >
      <span className="grid size-4 place-items-center rounded bg-fg text-[9px] font-bold text-bg">S</span>
      {label}
    </a>
  );
}

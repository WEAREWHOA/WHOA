import Link from "next/link";

import {
  createCategoryAction,
  removeVariationAction,
  saveProductAction,
} from "@/app/portal/inventory/products/actions";
import ProductPhotos from "@/components/portal/products/ProductPhotos";
import ProductVariations from "@/components/portal/products/ProductVariations";
import type { StoredProduct } from "@/lib/productStore";
import type { ProductCategory } from "@/lib/types";

/**
 * One product, as a form.
 *
 * SERVER-RENDERED, posting to a Server Action, with client components
 * only where the page genuinely has to change under somebody's hands:
 * the photos, which upload as they are chosen, and the variation rows,
 * which can be added and reordered. Everything else is a plain input
 * that works with no JavaScript at all, which matters because this
 * screen will be used on a phone in a stockroom.
 *
 * Shared by the new-product page and the edit page rather than written
 * twice: they differ in what they are given, not in what they do.
 */

interface Props {
  /** Null when creating. */
  product: StoredProduct | null;
  /** The id photos are already filed under, for a product not yet saved. */
  draftId: string;
  categories: ProductCategory[];
  /**
   * True when the shop is still reading Square's catalogue, for the
   * warning below.
   */
  shopReadsSquare: boolean;
  saved?: boolean;
  created?: boolean;
  variationRemoved?: boolean;
  categoryCreated?: boolean;
  error?: string;
  /** Saved here, but Square would not take it. See squareCatalogPush. */
  squareProblem?: string;
}

const REMOVE_FORM = "removeVariationForm";

export default function ProductForm({
  product,
  draftId,
  categories,
  shopReadsSquare,
  saved,
  created,
  variationRemoved,
  categoryCreated,
  error,
  squareProblem,
}: Props) {
  const isNew = product === null;
  const id = product?.id ?? draftId;
  const chosen = new Set(product?.categoryIds ?? []);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl tracking-wide">
            {isNew ? "New product" : product.name}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {isNew
              ? "This goes straight into our own catalogue. Square is not involved."
              : "Changes show on the site straight away."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!isNew && product.sellsOnline && product.active && (
            <Link
              href={`/shop/${product.slug}`}
              className="border-border-strong rounded-full border px-5 py-2.5 text-xs font-semibold tracking-wide uppercase"
            >
              View in shop
            </Link>
          )}
          <Link
            href="/portal/inventory/products"
            className="border-border-strong rounded-full border px-5 py-2.5 text-xs font-semibold tracking-wide uppercase"
          >
            All products
          </Link>
        </div>
      </div>

      {saved && (
        <p className="border-tier-icon bg-tier-icon/15 text-ok-ink rounded-lg border px-4 py-3 text-sm">
          {created ? "Created." : "Saved."}{" "}
          {shopReadsSquare
            ? "It is in our catalogue, which the shop is not reading yet."
            : "The shop is showing it now."}
        </p>
      )}
      {/* SAVED EITHER WAY. Said out loud rather than only logged,
          because the consequence is specific and local: the thing is
          in the shop and the till does not know about it. Somebody at
          the counter needs to know that before a customer does. */}
      {squareProblem && (
        <div className="rounded-lg border border-border px-4 py-3 text-sm">
          <p className="font-semibold">Saved, but Square did not take it.</p>
          <p className="mt-1 text-muted">
            It is live on the site. The till will not find it until this is sorted, and saving
            again tries once more. Square said: {squareProblem}
          </p>
        </div>
      )}
      {variationRemoved && (
        <p className="rounded-lg border border-border px-4 py-3 text-sm text-muted">
          Option removed. Its sales history is kept.
        </p>
      )}
      {categoryCreated && (
        <p className="rounded-lg border border-border px-4 py-3 text-sm text-muted">
          Category created. Tick it below and save.
        </p>
      )}
      {error && (
        <p className="border-flame-1/40 bg-flame-1/10 text-flame-ink rounded-lg border px-4 py-3 text-sm">
          {error}
        </p>
      )}

      {/* WORTH SAYING, because otherwise this screen looks broken.
          The shop is reading Square's catalogue, so a product saved
          here is real and stored and will not appear on the site until
          somebody switches the shop over. Saying nothing would have
          people saving the same product three times. */}
      {shopReadsSquare && (
        <div className="rounded-lg border border-border px-4 py-3 text-sm text-muted">
          <p className="font-semibold">The shop is still reading Square&apos;s catalogue.</p>
          <p className="mt-1">
            Anything saved here is stored properly and will not show on the site yet. Run the
            import and then switch the shop over on the{" "}
            <Link href="/portal/inventory" className="underline">
              inventory tab
            </Link>
            .
          </p>
        </div>
      )}

      {/* The removal form sits outside the main one, because a form
          cannot be nested inside another. The buttons in the variation
          rows target it by id. */}
      {!isNew && (
        <form id={REMOVE_FORM} action={removeVariationAction} className="hidden">
          <input type="hidden" name="productId" value={product.id} />
        </form>
      )}

      <form action={saveProductAction} className="flex flex-col gap-6">
        {/* THE ID, and it lives here rather than inside the photo
            component where it started. The photos are filed under it
            before the product exists, so the two have to agree, and a
            hidden field tucked inside a component that somebody might
            later reorganise is a hidden field that can go missing. If
            it did, every edit would quietly create a new product
            instead of changing the one on screen.

            For a new product this is the id the page minted, so the
            product is saved under the same id its photos are already
            filed against rather than getting a fresh one and leaving
            them in a folder named after nothing. */}
        <input type="hidden" name="id" value={id} />

        <section className="card-surface rounded-2xl p-5">
          <h2 className="font-display text-lg tracking-wide">What it is</h2>

          <label className="mt-4 block">
            <span className="text-[0.65rem] font-semibold tracking-wide uppercase text-muted">
              Name
            </span>
            <input
              type="text"
              name="name"
              defaultValue={product?.name ?? ""}
              required
              maxLength={200}
              className="mt-1 w-full rounded-lg border border-border bg-transparent px-3 py-2"
            />
          </label>

          <label className="mt-4 block">
            <span className="text-[0.65rem] font-semibold tracking-wide uppercase text-muted">
              Description
            </span>
            <textarea
              name="description"
              defaultValue={product?.description ?? ""}
              rows={5}
              className="mt-1 w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm"
            />
          </label>

          <label className="mt-4 block">
            <span className="text-[0.65rem] font-semibold tracking-wide uppercase text-muted">
              Web address
            </span>
            <input
              type="text"
              name="slug"
              defaultValue={product?.slug ?? ""}
              placeholder="Left blank, it is made from the name"
              className="mt-1 w-full rounded-lg border border-border bg-transparent px-3 py-2 font-mono text-sm"
            />
            {/* CHANGING THIS CHANGES A LIVE URL, which is why it is a
                field rather than something computed: it should be a
                deliberate act, not a side effect of a rename. */}
            <span className="mt-1 block text-xs text-muted">
              {product
                ? `Currently /shop/${product.slug}. Changing it breaks any link already out there; the old address stops working.`
                : "This is the page address customers and search engines will use."}
            </span>
          </label>
        </section>

        <section className="card-surface rounded-2xl p-5">
          <h2 className="font-display text-lg tracking-wide">Photos</h2>
          <ProductPhotos productId={id} initial={product?.imageUrls ?? []} />
          {/* Square's structured options (Size, Colour with swatches)
              come from imported products and the shop reads them to
              draw the swatches. Carried through untouched rather than
              dropped, or a typo fix would strip the swatches off every
              imported product. */}
          <input
            type="hidden"
            name="options"
            value={JSON.stringify(product?.options ?? [])}
          />
        </section>

        <section className="card-surface rounded-2xl p-5">
          <h2 className="font-display text-lg tracking-wide">Options, prices and stock</h2>
          <p className="mt-1 text-sm text-muted">
            What is actually bought and counted. If it only comes one way, leave the single Default
            row and put the price on it.
          </p>
          <ProductVariations
            productId={product?.id ?? ""}
            initial={product?.variations ?? []}
            removeFormId={REMOVE_FORM}
          />
        </section>

        <section className="card-surface rounded-2xl p-5">
          <h2 className="font-display text-lg tracking-wide">Where it sells</h2>

          <div className="mt-3 flex flex-col gap-3">
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                name="active"
                defaultChecked={product?.active ?? true}
                className="mt-0.5 h-4 w-4"
              />
              <span>
                <span className="font-semibold">Live</span>
                <span className="block text-muted">
                  Off keeps everything (its address, its reviews, its sales history) and takes it off
                  the site. It stays on the inventory screen, because the stock is still real.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                name="sellsOnline"
                defaultChecked={product?.sellsOnline ?? true}
                className="mt-0.5 h-4 w-4"
              />
              <span>
                <span className="font-semibold">Sells online</span>
                <span className="block text-muted">
                  Off means it cannot be reached on the website at all, not even by typing its
                  address. For things sold only over the counter.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                name="sellsRetail"
                defaultChecked={product?.sellsRetail ?? true}
                className="mt-0.5 h-4 w-4"
              />
              <span>
                <span className="font-semibold">Sells in the shop</span>
                <span className="block text-muted">Available to the register.</span>
              </span>
            </label>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="text-[0.65rem] font-semibold tracking-wide uppercase text-muted">
                Order on the shop grid
              </span>
              <input
                type="number"
                name="sort"
                step={1}
                defaultValue={product?.sort ?? ""}
                placeholder="Blank sorts by name"
                className="mt-1 w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm"
              />
              <span className="mt-1 block text-xs text-muted">
                Lower comes first. Anything left blank sorts after everything with a number.
              </span>
            </label>

            <label className="block">
              <span className="text-[0.65rem] font-semibold tracking-wide uppercase text-muted">
                Whose work it is
              </span>
              <input
                type="text"
                name="ownerCode"
                defaultValue={product?.ownerCode ?? ""}
                placeholder="An artist or vendor code, if it is not ours"
                className="mt-1 w-full rounded-lg border border-border bg-transparent px-3 py-2 font-mono text-sm uppercase"
              />
              {/* NOT A LABEL. The inventory screen reads this to mark a
                  line as consignment, which is the difference between
                  stock the shop owns and somebody else's painting that
                  happens to be on the same shelf. */}
              <span className="mt-1 block text-xs text-muted">
                Marks the stock as consignment: on the shelf, but not ours.
              </span>
            </label>
          </div>
        </section>

        <section className="card-surface rounded-2xl p-5">
          <h2 className="font-display text-lg tracking-wide">Categories</h2>
          {categories.length === 0 ? (
            <p className="mt-2 text-sm text-muted">
              There are no categories yet. Make one below, or bring them over from Square with the
              import.
            </p>
          ) : (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {categories.map((category) => (
                <li key={category.id}>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="categoryId"
                      value={category.id}
                      defaultChecked={chosen.has(category.id)}
                      className="h-4 w-4"
                    />
                    <span className={category.parentId ? "pl-3 text-muted" : ""}>
                      {category.parentId ? `↳ ${category.name}` : category.name}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="ba-btn">
            {isNew ? "CREATE PRODUCT" : "SAVE CHANGES"}
          </button>
          <Link href="/portal/inventory/products" className="text-sm text-muted underline">
            Cancel
          </Link>
        </div>
      </form>

      {/* Its own form, below the product's, because creating a category
          mid-edit should not post a half-finished product. */}
      <form
        action={createCategoryAction}
        className="rounded-xl border border-border p-4 sm:flex sm:items-end sm:gap-3"
      >
        <input
          type="hidden"
          name="back"
          value={isNew ? "/portal/inventory/products/new" : `/portal/inventory/products/${id}`}
        />
        <label className="block flex-1">
          <span className="text-[0.65rem] font-semibold tracking-wide uppercase text-muted">
            New category
          </span>
          <input
            type="text"
            name="categoryName"
            required
            className="mt-1 w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm"
          />
        </label>
        <label className="mt-3 block flex-1 sm:mt-0">
          <span className="text-[0.65rem] font-semibold tracking-wide uppercase text-muted">
            Under
          </span>
          <select
            name="parentId"
            className="mt-1 w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm"
          >
            <option value="">Nothing, it is a top-level one</option>
            {categories
              .filter((c) => !c.parentId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </label>
        <button
          type="submit"
          className="border-border-strong mt-3 rounded-full border px-5 py-2.5 text-xs font-semibold tracking-wide uppercase sm:mt-0"
        >
          Add
        </button>
      </form>
    </div>
  );
}

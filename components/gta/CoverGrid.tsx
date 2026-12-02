import Link from "next/link";

import { GTA_PANELS } from "@/lib/gta";

/**
 * The cover.
 *
 * Seven panels in an uneven grid with hard black gutters, which is
 * the arrangement being parodied; a tidy three by three would read as
 * a set of cards instead. Every panel is a real link to a real page,
 * so this is navigation wearing a costume rather than decoration.
 *
 * A panel shows a photograph when it has one and a graded colour
 * field when it does not. The field is honestly a placeholder: this
 * kind of poster is photography, cut out and pushed hard, and no
 * arrangement of gradients is going to pass for it. The markup is
 * the same either way so the swap is adding a path in lib/gta.ts.
 */
export default function CoverGrid() {
  return (
    <div className="gta-cover">
      {GTA_PANELS.map((panel) => (
        <Link
          key={panel.href}
          href={panel.href}
          className="gta-panel"
          data-tone={panel.tone}
          style={{ gridArea: panel.area }}
        >
          {panel.image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              className="gta-panel-shot"
              src={panel.image}
              alt=""
              style={panel.focus ? { objectPosition: panel.focus } : undefined}
              loading="lazy"
              decoding="async"
            />
          )}
          {panel.image && <span className="gta-panel-scrim" aria-hidden />}
          <span className="gta-panel-kicker">{panel.kicker}</span>
          <span className="gta-panel-title">{panel.title}</span>
        </Link>
      ))}
    </div>
  );
}

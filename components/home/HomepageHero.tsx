import PsychedelicBackground from "@/components/home/PsychedelicBackground";
import SolarSystem from "@/components/home/SolarSystem";
import RocketTrail from "@/components/home/RocketTrail";

/**
 * The homepage, as its own component.
 *
 * Lifted out of app/page.tsx unchanged so the one-day WHOA Town
 * takeover can render the real site as the thing that glitches apart,
 * rather than a drawing of it. Two copies of this markup would have
 * meant the boot sequence slowly stopped looking like the homepage it
 * is supposed to be tearing up.
 */
export default function HomepageHero({
  /**
   * "still" drops the two full-screen animations and keeps the part
   * that makes this recognisable as the homepage: the orrery, its
   * planet links and the logo in the middle of them.
   *
   * It exists for the boot sequence, and it is not a cosmetic
   * preference. PsychedelicBackground is a canvas repainted every
   * frame through requestAnimationFrame, which no amount of CSS can
   * pause, and running it under the glitch cost two thirds of the
   * frame rate: 27fps on a desktop and 10fps with the CPU throttled
   * to something like a mid-range phone, against 63fps once the boot
   * was over. Nobody can see a twinkling starfield through two
   * seconds of tearing, and a stuttering glitch reads as a broken
   * site rather than a deliberate one.
   *
   * RocketTrail goes with it: it is below the fold, nothing scrolls
   * while the boot screen is up, so it is work nobody sees either.
   */
  motion = "full",
}: {
  motion?: "full" | "still";
}) {
  const still = motion === "still";

  return (
    <>
      {/* min-h-screen on its own put a whole screen between arriving and
          seeing anything to buy. Still full height on a desktop, where
          the solar system is the point; on a phone it gives the rail
          below it room to peek, which is what says keep scrolling. */}
      <section className="relative flex min-h-[78vh] flex-col items-center justify-center overflow-hidden px-6 py-16 text-center sm:min-h-screen">
        {!still && <PsychedelicBackground />}
        <SolarSystem />
      </section>

      {/* Follow the smoke. The trail draws itself as the page moves, so
          there is always a little more of it below where you are. */}
      {!still && <RocketTrail />}
    </>
  );
}

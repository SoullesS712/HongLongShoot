import { useEffect, useMemo, useState } from 'react';
import { ClosetPage } from './components/ClosetPage';
import { ComparePage } from './components/ComparePage';
import { FittingPage, MAX_PINNED, putOn } from './components/FittingPage';
import { ProfilePage } from './components/ProfilePage';
import { DEFAULT_PROFILE, LIGHTS, SAMPLES, SCENES } from './data';
import { matchSets, wearingOf, type Context } from './match';
import { eraseAll, newId, useCloset, useSaved } from './store';
import type { LightId, Look, PinnedLook, Profile, SceneId } from './types';

const PAGES = [
  { id: 'fit', name: 'ลองชุด' },
  { id: 'closet', name: 'ตู้เสื้อผ้า' },
  { id: 'compare', name: 'เทียบชุด' },
  { id: 'me', name: 'หุ่นของฉัน' },
] as const;
type Page = (typeof PAGES)[number]['id'];

const pageFromHash = (): Page => PAGES.find((page) => `#${page.id}` === location.hash)?.id ?? 'fit';

const goTo = (page: Page) => {
  location.hash = page;
};

function usePage(): Page {
  const [page, setPage] = useState<Page>(pageFromHash);
  useEffect(() => {
    const follow = () => {
      setPage(pageFromHash());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, []);
  return page;
}

const START_LOOK: Look = { topId: 's-shirt-white', bottomId: 's-jeans', button: 'relaxed', tuck: true };
const LOOK_KEYS = ['topId', 'bottomId', 'outerId', 'dressId', 'button', 'tuck', 'tint'] as const;

const sameLook = (a: Look, b: Look) => LOOK_KEYS.every((key) => a[key] === b[key]);

export function App() {
  const page = usePage();
  const [profile, setProfile] = useSaved<Profile>('profile', DEFAULT_PROFILE);
  const [look, setLook] = useSaved<Look>('look', START_LOOK);
  const [pinned, setPinned] = useSaved<PinnedLook[]>('pinned', []);
  const [chosen, setChosen] = useSaved<string | null>('chosen', null);
  const [sceneId, setScene] = useSaved<SceneId>('scene', 'sea');
  const [lightId, setLight] = useSaved<LightId>('light', 'evening');
  const [showSamples, setShowSamples] = useSaved<boolean>('samples', true);
  const { mine, problem, save, remove } = useCloset();

  const samples = useMemo(
    () => SAMPLES.filter((garment) => garment.sample?.includes(profile.figure)),
    [profile.figure],
  );
  const closet = useMemo(() => (showSamples ? [...mine, ...samples] : mine), [mine, samples, showSamples]);
  const all = useMemo(() => [...mine, ...SAMPLES], [mine]);
  const context: Context = {
    profile,
    scene: SCENES.find((scene) => scene.id === sceneId) ?? SCENES[0],
    light: LIGHTS.find((light) => light.id === lightId) ?? LIGHTS[0],
  };

  const changeProfile = (next: Profile) => {
    setProfile(next);
    if (next.figure === profile.figure) return;
    // Samples differ per figure: swap the look when it wears a sample the new figure does not have.
    const offered = [...mine, ...SAMPLES.filter((garment) => garment.sample?.includes(next.figure))];
    const ids = [look.topId, look.bottomId, look.outerId, look.dressId].filter((id) => id !== undefined);
    if (ids.every((id) => offered.some((garment) => garment.id === id))) return;
    const match = matchSets(offered, { ...context, profile: next }, 1)[0];
    if (match) setLook(match.look);
  };

  return (
    <>
      <header className="bar">
        <a className="brand" href="#fit">
          HongLongShoot <span>ห้องลองชุด</span>
        </a>
        <nav aria-label="หน้าหลัก">
          {PAGES.map((item) => (
            <a key={item.id} href={`#${item.id}`} aria-current={item.id === page ? 'page' : undefined}>
              {item.name}
              {item.id === 'compare' && pinned.length > 0 && <sup>{pinned.length}</sup>}
            </a>
          ))}
        </nav>
      </header>

      {page === 'fit' && (
        <FittingPage
          context={context}
          look={look}
          closet={closet}
          all={all}
          pinnedCount={pinned.length}
          isPinned={pinned.some((item) => sameLook(item, look))}
          onLook={setLook}
          onPin={() => setPinned((list) => (list.length < MAX_PINNED ? [...list, { ...look, id: newId() }] : list))}
          onScene={setScene}
          onLight={setLight}
          onCompare={() => goTo('compare')}
        />
      )}
      {page === 'closet' && (
        <ClosetPage
          profile={profile}
          mine={mine}
          samples={samples}
          showSamples={showSamples}
          problem={problem}
          onShowSamples={setShowSamples}
          onSave={save}
          onRemove={remove}
          onTry={(garments) => {
            setLook(garments.reduce(putOn, look));
            goTo('fit');
          }}
        />
      )}
      {page === 'compare' && (
        <ComparePage
          context={context}
          pinned={pinned}
          all={all}
          chosen={chosen ?? undefined}
          onChoose={(id) => setChosen(id ?? null)}
          onWear={(item) => {
            setLook({ ...item });
            goTo('fit');
          }}
          onRemove={(id) => setPinned((list) => list.filter((item) => item.id !== id))}
          onScene={setScene}
          onLight={setLight}
          onBack={() => goTo('fit')}
        />
      )}
      {page === 'me' && (
        <ProfilePage
          profile={profile}
          wearing={wearingOf(look, all)}
          button={look.button}
          tuck={look.tuck}
          onChange={changeProfile}
          onDone={() => goTo('fit')}
          onErase={() => {
            void eraseAll().finally(() => location.reload());
          }}
        />
      )}
    </>
  );
}

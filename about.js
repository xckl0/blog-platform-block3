import { bindThemeChoices } from './theme.js?v=2';

const flow = document.querySelector('.project-flow');
const replay = document.querySelector('.project-flow__replay');
const pulse = document.querySelector('.project-flow__pulse');
const dots = Array.from(document.querySelectorAll('.project-flow__dot'));
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const projectLink = document.querySelector('.top__nav a[href="#project"]');
const featuresLink = document.querySelector('.top__nav a[href="#features"]');
const features = document.querySelector('#features');
let activeLink = projectLink;
let travellingLight;

if (new URLSearchParams(location.search).has('demo')) {
  for (const link of document.querySelectorAll('a[href^="./#"]')) {
    link.search = '?demo';
  }
}

function updateNavigation() {
  const { clientHeight, scrollHeight, scrollTop } = document.documentElement;
  const maxScroll = scrollHeight - clientHeight;
  const reachedFeatures = features.getBoundingClientRect().top <= clientHeight * .42;
  const atBottom = maxScroll - scrollTop <= 2;
  const atFeatures = maxScroll <= 2
    ? location.hash === '#features'
    : scrollTop > 1 && (reachedFeatures || atBottom);
  const nextLink = atFeatures ? featuresLink : projectLink;
  if (nextLink === activeLink) return;
  activeLink.removeAttribute('aria-current');
  nextLink.setAttribute('aria-current', 'location');
  activeLink = nextLink;
}

updateNavigation();
bindThemeChoices(document.querySelector('.theme-switch'));
window.addEventListener('hashchange', updateNavigation);
window.addEventListener('scroll', updateNavigation, { passive: true });
window.addEventListener('resize', updateNavigation);
window.addEventListener('pageshow', updateNavigation);

function playSignal() {
  travellingLight?.cancel();
  if (motion.matches) return;

  const points = [];
  for (const dot of dots) {
    const step = dot.parentElement;
    const next = {
      x: step.offsetLeft + step.clientLeft + dot.offsetLeft + dot.offsetWidth / 2,
      y: step.offsetTop + step.clientTop + dot.offsetTop + dot.offsetHeight / 2,
    };
    const previous = points.at(-1);
    if (previous) {
      const corner = step.offsetTop;
      points.push({ x: previous.x, y: corner }, { x: next.x, y: corner });
    }
    points.push(next);
  }
  const distances = [0];
  for (let i = 1; i < points.length; i++) {
    distances.push(distances.at(-1) + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  }
  const total = distances.at(-1);
  if (total <= 0) return;
  const frames = points.map(({ x, y }, i) => ({
    transform: `translate(${x}px, ${y}px) translate(-50%, -50%)`,
    offset: distances[i] / total * .88 + .04,
    opacity: 1,
  }));
  travellingLight = pulse.animate([
    { ...frames[0], offset: 0, opacity: 0 },
    ...frames,
    { ...frames.at(-1), offset: 1, opacity: 0 },
  ], { duration: 1500, delay: 480, easing: 'linear' });
}

function updateReplay() {
  replay.hidden = motion.matches;
  if (motion.matches) travellingLight?.cancel();
}

updateReplay();
playSignal();
motion.addEventListener('change', updateReplay);
window.addEventListener('resize', () => travellingLight?.cancel());
replay.addEventListener('click', () => {
  flow.classList.remove('project-flow--playing');
  // Commit the class removal so the CSS animation can restart on the same element.
  void flow.offsetWidth;
  flow.classList.add('project-flow--playing');
  playSignal();
});

if ('IntersectionObserver' in window) {
  const featureCards = [...features.querySelectorAll('.features__list li')];
  const guides = [...document.querySelectorAll('.guide')];
  const cards = [...featureCards, ...document.querySelectorAll('.guide__list > div')];
  const replayCards = features.querySelector('.features__replay');
  const main = features.parentElement;
  const wideCards = matchMedia('(min-width: 48rem)');
  let measuredWidth;
  const observer = new IntersectionObserver(entries => {
    if (motion.matches) return;
    if (wideCards.matches) {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      playCards();
      return;
    }

    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('card--sliding-down');
      observer.unobserve(entry.target);
    }
  }, { threshold: .15 });

  function playCards() {
    main.classList.remove('cards--entering');
    measuredWidth = main.clientWidth;
    const origin = featureCards[0].getBoundingClientRect();
    const positions = cards.map(card => [card, card.getBoundingClientRect()]);
    for (const [card, bounds] of positions) {
      card.style.setProperty('--card-start-x', `${origin.left - bounds.left}px`);
      card.style.setProperty('--card-start-y', `${origin.top - bounds.top}px`);
      card.style.setProperty('--card-start-scale', Math.min(1, origin.width / bounds.width, origin.height / bounds.height));
    }
    main.classList.add('cards--entering');
  }

  function watchCards() {
    observer.disconnect();
    main.classList.remove('cards--entering');
    cards.forEach(card => card.classList.remove('card--sliding-down'));
    replayCards.hidden = motion.matches;
    if (motion.matches) return;
    const targets = wideCards.matches ? [features, ...guides] : cards;
    targets.forEach(target => observer.observe(target));
  }

  watchCards();
  replayCards.addEventListener('click', watchCards);
  motion.addEventListener('change', watchCards);
  wideCards.addEventListener('change', watchCards);
  window.addEventListener('resize', () => {
    if (main.clientWidth !== measuredWidth) main.classList.remove('cards--entering');
  });
}

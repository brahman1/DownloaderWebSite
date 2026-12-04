// Content stays visible without JavaScript: the hidden-until-scrolled style only applies under .js.
document.documentElement.classList.add('js');

document.addEventListener('DOMContentLoaded', () => {
  const animated = document.querySelectorAll('.animate-on-scroll');
  if (!('IntersectionObserver' in window)) {
    animated.forEach(el => el.classList.add('visible'));
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1 });
  animated.forEach(el => observer.observe(el));
});

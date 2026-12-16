// Sharing and navigation for the common report. build.mts puts it at the end of the page.
(() => {
  // "Share HTML" sends this clean copy, taken before report.js adds anything to the page.
  // It is only for reading, so it has no share buttons and no PDF inside.
  const copy = document.documentElement.cloneNode(true) as HTMLElement;
  copy.removeAttribute('class');
  for (const el of copy.querySelectorAll('.share-tools, #report-pdf')) el.remove();

  const name = document.body.dataset.file;
  const notice = document.querySelector<HTMLElement>('.notice')!;
  let timer: number;
  const say = (text: string) => {
    notice.textContent = text;
    notice.classList.add('show');
    clearTimeout(timer);
    timer = window.setTimeout(() => notice.classList.remove('show'), 7000);
  };

  const pdfFile = () => {
    const bytes = Uint8Array.from(atob(document.getElementById('report-pdf')!.textContent!), (c) => c.charCodeAt(0));
    return new File([bytes], `${name}.pdf`, { type: 'application/pdf' });
  };
  const htmlFile = () => new File([`<!DOCTYPE html>\n${copy.outerHTML}\n`], `${name}.html`, { type: 'text/html' });

  const save = (file: File) => {
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  };
  const share = async (file: File) => {
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: document.title });
        return;
      } catch (error) {
        if ((error as Error).name === 'AbortError') return; // the person closed the share window
      }
    }
    save(file);
    say(`This browser can't share files directly, so ${file.name} was downloaded. Attach it to your message.`);
  };

  document.querySelector<HTMLElement>('.share-tools')?.addEventListener('click', (e) => {
    const action = (e.target as Element).closest('button')?.dataset.action;
    if (action === 'share-pdf') share(pdfFile());
    if (action === 'share-html') share(htmlFile());
    if (action === 'save-pdf') {
      save(pdfFile());
      say(`Saving ${name}.pdf to your downloads.`);
    }
  });

  // Printing from the browser includes the tables that are closed on screen
  let opened: HTMLDetailsElement[] = [];
  addEventListener('beforeprint', () => {
    opened = [...document.querySelectorAll<HTMLDetailsElement>('details.fold:not([open])')];
    for (const fold of opened) fold.open = true;
  });
  addEventListener('afterprint', () => {
    for (const fold of opened) fold.open = false;
  });

  // Mark the section being read
  const header = document.querySelector('header')!;
  const nav = document.querySelector<HTMLElement>('.jump')!;
  const links = [...nav.querySelectorAll('a')];
  const sections = [...document.querySelectorAll('main > section')].reverse();
  let current: Element | undefined;
  const mark = () => {
    const line = Math.max(0, header.getBoundingClientRect().bottom) + innerHeight * 0.25;
    const section = sections.find((s) => s.getBoundingClientRect().top <= line) ?? sections.at(-1);
    if (!section || section === current) return;
    current = section;
    for (const link of links) {
      if (link.hash === `#${section.id}`) {
        link.setAttribute('aria-current', 'true');
        nav.scrollTo({ left: link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2 });
      } else {
        link.removeAttribute('aria-current');
      }
    }
  };
  addEventListener('scroll', () => requestAnimationFrame(mark), { passive: true });
  mark();
})();

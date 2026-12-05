import { api } from '../api.js';
import { escapeHtml, showToast } from '../utils.js';
import { FIXED_GROUPS } from '../groups.js';

export async function renderProfile(root) {
  let isAdmin = false;
  try {
    const me = await api.getMe();
    isAdmin = Boolean(me?.isAdmin);
  } catch {
    isAdmin = false;
  }

  root.innerHTML = `
    <section class="space-y-3">
      <div class="card-soft">
        <h2 class="text-lg font-semibold">Как вести учёт</h2>
        <p class="guide-lead">Записали операцию — сумма сама попадает в свод на главной и в отчёты.</p>
      </div>
      ${guideSteps()
        .map(
          (step, index) => `
        <article class="card-soft guide-step">
          <div class="guide-num">${index + 1}</div>
          <div>
            <h3>${step.title}</h3>
            ${step.paragraphs.map((text) => `<p>${text}</p>`).join('')}
            <figure class="guide-shot">
              <img src="${step.image}" alt="${escapeHtml(step.alt)}" />
            </figure>
          </div>
        </article>`
        )
        .join('')}

      ${
        isAdmin
          ? `<div class="card-soft" id="candidates-card">
              <h2 class="mb-1 text-lg font-semibold">Позиции на рассмотрение в общий каталог</h2>
              <p class="catalog-note">Новые названия, которые создают в учёте. Можно поправить имя и сразу опубликовать: продажи перейдут на эту позицию. Если это уже есть в каталоге, выберите похожую и подмените.</p>
              <div id="candidates-list"><p class="text-sm text-soil-700/60">Загрузка…</p></div>
            </div>`
          : ''
      }
    </section>
  `;

  if (isAdmin) loadCandidates(root);
}

function guideSteps() {
  return [
    {
      title: 'Три кнопки на главной',
      paragraphs: [
        'Сверху итог месяца: выручка, затраты и прибыль.',
        'Зелёная «Продажа» — растение ушло покупателю. «Закупка» — растения привезли. «Расходник» — грунт, доставка, упаковка, без растения.',
      ],
      image: '/img/guide/home.webp',
      alt: 'Главная. Стрелка «свод месяца» указывает на выручку, затраты и прибыль. На зелёной кнопке «Продажа» подпись «продали», под жёлтыми кнопками — «привезли» и «без растения».',
    },
    {
      title: 'Продажа и закупка',
      paragraphs: [
        'Форма одна и та же. Введите часть названия и нажмите строку — она станет зелёной. Укажите количество и цену за штуку.',
        'Если помните только общую сумму, впишите её в «Или сумма». Комментарий можно не заполнять. «Сохранить» — и операция на главной.',
        'Продажа увеличивает выручку, закупка — затраты.',
      ],
      image: '/img/guide/sale.webp',
      alt: 'Форма продажи. Подписи: «1 имя» у поиска, «2 нажмите» у выбранной строки, «за штуку» у цены и «вся сумма» у поля общей суммы.',
    },
    {
      title: 'Растения нет в списке',
      paragraphs: [
        'Введите название как есть, выберите группу и нажмите «Создать». Позиция запишется вместе с операцией.',
        'Имя потом можно поправить в ассортименте: новое название появится и в уже созданных операциях, и в отчётах.',
      ],
      image: '/img/guide/create.webp',
      alt: 'Поиск «розовая мечта», которого нет в каталоге. Рамка вокруг групп с подписью «группа» и рамка вокруг кнопки «Создать».',
    },
    {
      title: 'Расходник',
      paragraphs: [
        'Только сумма и комментарий. Комментарий обязателен: так потом видно, на что ушли деньги.',
      ],
      image: '/img/guide/expense.webp',
      alt: 'Форма расходника: в поле суммы подпись «сумма», в комментарии «Доставка грунта» подпись «обязательно».',
    },
    {
      title: 'История',
      paragraphs: [
        'Вкладка внизу экрана. Сверху отберите период — месяц или всё время — и тип операции.',
        '«Изм.» открывает ту же форму. Крестик удаляет операцию.',
      ],
      image: '/img/guide/history.webp',
      alt: 'История. Стрелка «период» указывает на «Месяц» и «Всё», стрелка «тип» — на фильтр операций, стрелка «изменить или ×» — на кнопки правки и удаления.',
    },
    {
      title: 'Отчёты',
      paragraphs: [
        'Те же итоги и ещё средний чек. На графике за текущий месяц — выручка и затраты. Кнопка «Всё время» добавляет на график прибыль.',
        'Ниже видно, какие растения продаются и что закупили, но почти не продали.',
      ],
      image: '/img/guide/reports.webp',
      alt: 'Отчёты. Стрелка «и прибыль» указывает на кнопку «Всё время». Ниже график выручки и затрат.',
    },
    {
      title: 'Ассортимент',
      paragraphs: [
        'Найдите растение по названию или откройте группу. Пока поле пустое, здесь растения, с которыми уже работали.',
        'У своей позиции справа «Изменить». Новое название сразу видно в операциях и отчётах.',
      ],
      image: '/img/guide/catalog.webp',
      alt: 'Ассортимент. Подпись «поиск» в строке названия, «группы» у фильтра групп, стрелка «меняет операции» указывает на кнопку «Изменить» у своей позиции.',
    },
  ];
}

async function loadCandidates(root) {
  const list = root.querySelector('#candidates-list');
  if (!list) return;
  try {
    const rows = await api.getCandidates();
    if (!rows.length) {
      list.innerHTML = '<p class="text-sm text-soil-700/60">Нет позиций на рассмотрение</p>';
      return;
    }
    const groups = FIXED_GROUPS.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
    list.innerHTML = rows
      .map((row) => {
        const similar = Array.isArray(row.similar) ? row.similar : [];
        const similarHtml = similar.length
          ? `<div class="review-similar">
              <div class="text-xs text-soil-700/60">Похожие в общем каталоге</div>
              ${similar
                .map(
                  (item) => `
                  <button type="button" class="btn-secondary btn-compact" data-use-preset="${item.id}"
                    data-name="${escapeHtml(item.name)}" data-group="${escapeHtml(item.group)}">
                    ${escapeHtml(item.name)} · ${escapeHtml(item.group)} · ${Math.round(Number(item.score) * 100)}%
                  </button>`
                )
                .join('')}
            </div>`
          : '<p class="text-xs text-soil-700/60">Похожих позиций в общем каталоге нет</p>';
        return `
        <form class="candidate-form list-item" data-id="${row.id}">
          <div class="min-w-0 flex-1 tight">
            <div class="text-xs text-soil-700/60">${row.users_count} чел.</div>
            <input class="field field-compact" name="name" value="${escapeHtml(row.display_name)}" />
            <select class="field field-compact" name="group">${groups}</select>
            ${similarHtml}
            <div class="flex gap-2">
              <button type="submit" class="btn-primary btn-compact">Опубликовать и подменить</button>
              <button type="button" data-reject class="btn-secondary btn-compact">Скрыть</button>
            </div>
          </div>
        </form>`;
      })
      .join('');
    list.querySelectorAll('select[name="group"]').forEach((select, index) => {
      const group = rows[index]?.group;
      if ([...select.options].some((option) => option.value === group)) select.value = group;
    });
    list.querySelectorAll('.candidate-form').forEach((form) => {
      const clearPreset = () => {
        delete form.dataset.presetId;
      };
      form.elements.name.addEventListener('input', clearPreset);
      form.elements.group.addEventListener('change', clearPreset);
      form.querySelectorAll('[data-use-preset]').forEach((button) => {
        button.addEventListener('click', () => {
          form.dataset.presetId = button.dataset.usePreset || button.dataset.presetId || '';
          form.elements.name.value = button.dataset.name || '';
          if ([...form.elements.group.options].some((option) => option.value === button.dataset.group)) {
            form.elements.group.value = button.dataset.group;
          }
          form.querySelectorAll('[data-use-preset]').forEach((item) => item.classList.remove('active'));
          button.classList.add('active');
        });
      });
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const data = new FormData(form);
        try {
          const result = await api.approveCandidate(form.dataset.id, {
            name: String(data.get('name') || ''),
            group: String(data.get('group') || ''),
            preset_id: form.dataset.presetId ? Number(form.dataset.presetId) : null,
          });
          const moved = Number(result?.moved_operations) || 0;
          showToast(
            form.dataset.presetId
              ? `Подменено на позицию каталога, продаж: ${moved}`
              : `Опубликовано в общий каталог, продаж: ${moved}`
          );
          await loadCandidates(root);
        } catch (err) {
          showToast(err.message);
        }
      });
      form.querySelector('[data-reject]').addEventListener('click', async () => {
        try {
          await api.rejectCandidate(form.dataset.id);
          showToast('Позиция скрыта');
          await loadCandidates(root);
        } catch (err) {
          showToast(err.message);
        }
      });
    });
  } catch (err) {
    list.innerHTML = `<p class="text-sm text-petal-600">${escapeHtml(err.message)}</p>`;
  }
}

/* ---------------- DOM ---------------- */
const searchBtn = document.getElementById('searchBtn');
const searchInput = document.getElementById('searchInput');
const recipeList = document.getElementById('recipeList');
const loading = document.getElementById('loading');
const recipeModal = document.getElementById('recipeModal');
const modalBody = document.getElementById('modalBody');
const closeModal = document.getElementById('closeModal');
const themeToggle = document.getElementById('themeToggle');
const suggestions = document.getElementById('suggestions');
const filtersRow = document.getElementById('filtersRow');
const randomBtn = document.getElementById('randomBtn');
const recipeOfDay = document.getElementById('recipeOfDay');
const hamburger = document.getElementById('hamburger');
const sectionTitle = document.getElementById('sectionTitle');
const toastHost = document.getElementById('toastHost');

const navTabs = document.querySelectorAll('.nav-tab');
const views = document.querySelectorAll('.view');
const favoritesList = document.getElementById('favoritesList');

const ingredientsInput = document.getElementById('ingredientsInput');
const ingredientsBtn = document.getElementById('ingredientsBtn');
const cuisineSelect = document.getElementById('cuisineSelect');
const sortSelect = document.getElementById('sortSelect');

const paletteBtn = document.getElementById('paletteBtn');
const commandPalette = document.getElementById('commandPalette');
const paletteInput = document.getElementById('paletteInput');
const paletteResults = document.getElementById('paletteResults');

const plannerFavorites = document.getElementById('plannerFavorites');
const plannerGrid = document.getElementById('plannerGrid');
const genShoppingBtn = document.getElementById('genShoppingBtn');
const pickerModal = document.getElementById('pickerModal');
const pickerList = document.getElementById('pickerList');
const closePicker = document.getElementById('closePicker');

const shoppingListEl = document.getElementById('shoppingList');
const shopItemInput = document.getElementById('shopItemInput');
const addShopItemBtn = document.getElementById('addShopItemBtn');
const clearShopBtn = document.getElementById('clearShopBtn');

const cookModal = document.getElementById('cookModal');
const closeCook = document.getElementById('closeCook');
const cookStepIndicator = document.getElementById('cookStepIndicator');
const wakeLockBadge = document.getElementById('wakeLockBadge');
const cookTitle = document.getElementById('cookTitle');
const cookStepText = document.getElementById('cookStepText');
const cookTimerArea = document.getElementById('cookTimerArea');
const cookPrev = document.getElementById('cookPrev');
const cookNext = document.getElementById('cookNext');

/* ---------------- State ---------------- */
let favorites = JSON.parse(localStorage.getItem('favorites')) || [];
let lastResults = [];
let currentView = 'search';
const mealCache = {}; // id -> full meal detail, avoids refetching

const DAYS = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const SLOTS = ['Breakfast','Lunch','Dinner'];
let mealPlan = JSON.parse(localStorage.getItem('mealPlan')) || {};
DAYS.forEach(d => { if (!mealPlan[d]) mealPlan[d] = { Breakfast: null, Lunch: null, Dinner: null }; });

let shoppingItems = JSON.parse(localStorage.getItem('shoppingList')) || [];
let pickerTarget = null; // { day, slot }

let currentMeal = null;
let cookSteps = [];
let cookIndex = 0;
let wakeLock = null;
let timerCounter = 0;

/* --------------- Helpers --------------- */
function saveFavorites(){ localStorage.setItem('favorites', JSON.stringify(favorites)); }
function savePlan(){ localStorage.setItem('mealPlan', JSON.stringify(mealPlan)); }
function saveShopping(){ localStorage.setItem('shoppingList', JSON.stringify(shoppingItems)); }
function escapeHtml(str=''){ return String(str).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#039;"); }

function withViewTransition(fn){
  if (document.startViewTransition) { document.startViewTransition(fn); }
  else { fn(); }
}

function showToast(message){
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  toastHost.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('leaving');
    setTimeout(() => toast.remove(), 220);
  }, 2600);
}

function showLoading(){
  loading.classList.remove('hidden');
  loading.innerHTML = Array.from({length: 6}).map(() => `
    <div class="skeleton-card">
      <div class="skeleton-img"></div>
      <div class="skeleton-line"></div>
      <div class="skeleton-line short"></div>
    </div>
  `).join('');
  recipeList.innerHTML = '';
}
function hideLoading(){ loading.classList.add('hidden'); loading.innerHTML = ''; }

/* ---------------- View switching ---------------- */
function switchView(view){
  withViewTransition(() => {
    views.forEach(v => v.classList.remove('active'));
    document.getElementById(`view-${view}`).classList.add('active');
    navTabs.forEach(b => {
      const active = b.dataset.view === view;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
    });
  });
  if (view === 'favorites') renderFavoritesView();
  if (view === 'planner') renderPlanner();
  if (view === 'shopping') renderShoppingList();
  if (document.body.classList.contains('nav-open')) {
    document.body.classList.remove('nav-open');
    hamburger.setAttribute('aria-expanded','false');
  }
}
navTabs.forEach(btn => btn.addEventListener('click', () => switchView(btn.dataset.view)));

/* ---------------- Render: recipe grid ---------------- */
function cardHTML(meal, isFav){
  return `
    <div class="recipe-card" data-id="${meal.idMeal}">
      <img src="${meal.strMealThumb}" alt="${escapeHtml(meal.strMeal)}" loading="lazy">
      <div class="card-body">
        <h3>${escapeHtml(meal.strMeal)}</h3>
        <div class="card-actions">
          <button class="btn view-btn" data-id="${meal.idMeal}">View recipe</button>
          <button class="btn fav-btn ${isFav ? 'active' : ''}" data-id="${meal.idMeal}">${isFav ? 'Saved' : 'Save'}</button>
        </div>
      </div>
    </div>`;
}

function renderRecipes(meals, title){
  lastResults = meals || [];
  if (title) sectionTitle.textContent = title;
  if (!meals.length) {
    recipeList.innerHTML = `<div class="empty-state"><strong>No recipes found</strong>Try a different search term or pick a category above.</div>`;
    return;
  }
  recipeList.innerHTML = meals.map(m => cardHTML(m, favorites.some(f => f.id === m.idMeal))).join('');
}

function renderFavoritesView(){
  if (!favorites.length) {
    favoritesList.innerHTML = `<div class="empty-state"><strong>No favorites yet</strong>Save recipes you like and they'll show up here.</div>`;
    return;
  }
  favoritesList.innerHTML = favorites.map(f => cardHTML({ idMeal: f.id, strMeal: f.name, strMealThumb: f.img }, true)).join('');
}

/* --------------- API Calls --------------- */
async function apiGet(url){
  const res = await fetch(url);
  return res.json();
}

async function fetchMealsBySearch(query){
  try{
    showLoading();
    const data = await apiGet(`https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(query)}`);
    hideLoading();
    return data.meals || [];
  } catch(err){ hideLoading(); console.error(err); showToast("Couldn't load recipes — check your connection and try again."); return []; }
}

async function fetchMealsByCategory(category){
  try{
    showLoading();
    const data = await apiGet(`https://www.themealdb.com/api/json/v1/1/filter.php?c=${encodeURIComponent(category)}`);
    hideLoading();
    return data.meals || [];
  } catch(err){ hideLoading(); console.error(err); showToast("Couldn't load this category — please try again."); return []; }
}

async function fetchMealsByArea(area){
  try{
    showLoading();
    const data = await apiGet(`https://www.themealdb.com/api/json/v1/1/filter.php?a=${encodeURIComponent(area)}`);
    hideLoading();
    return data.meals || [];
  } catch(err){ hideLoading(); console.error(err); showToast("Couldn't load this cuisine — please try again."); return []; }
}

async function fetchMealsByIngredients(str){
  const ings = str.split(',').map(s => s.trim()).filter(Boolean);
  if (!ings.length) { showToast('Enter at least one ingredient.'); return []; }
  try{
    showLoading();
    const lists = await Promise.all(ings.map(ing =>
      apiGet(`https://www.themealdb.com/api/json/v1/1/filter.php?i=${encodeURIComponent(ing)}`).then(d => d.meals || [])
    ));
    hideLoading();
    const [first, ...rest] = lists;
    if (!first) return [];
    return first.filter(m => rest.every(list => list.some(x => x.idMeal === m.idMeal)));
  } catch(err){ hideLoading(); console.error(err); showToast("Couldn't search by ingredients."); return []; }
}

async function fetchMealById(id){
  if (mealCache[id]) return mealCache[id];
  try{
    const data = await apiGet(`https://www.themealdb.com/api/json/v1/1/lookup.php?i=${id}`);
    const meal = (data.meals && data.meals[0]) || null;
    if (meal) mealCache[id] = meal;
    return meal;
  } catch(err){ console.error(err); showToast("Couldn't load that recipe — please try again."); return null; }
}

async function fetchRandomMeal(){
  try{
    const data = await apiGet(`https://www.themealdb.com/api/json/v1/1/random.php`);
    return (data.meals && data.meals[0]) || null;
  } catch(err){ console.error(err); showToast("Couldn't fetch a random recipe — please try again."); return null; }
}

async function loadCategories(){
  try{
    const data = await apiGet('https://www.themealdb.com/api/json/v1/1/categories.php');
    const cats = (data.categories || []).map(c => c.strCategory);
    if (!cats.length) return;
    const html = cats.map(c => `<button class="filter-btn" data-category="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('');
    filtersRow.insertAdjacentHTML('afterbegin', html);
  } catch(err){ console.error(err); }
}

async function loadCuisines(){
  try{
    const data = await apiGet('https://www.themealdb.com/api/json/v1/1/list.php?a=list');
    const areas = (data.meals || []).map(m => m.strArea).sort();
    cuisineSelect.innerHTML = '<option value="">Cuisine…</option>' + areas.map(a => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`).join('');
  } catch(err){ console.error(err); }
}

/* --------------- UI Actions --------------- */
async function handleSearch(){
  const q = searchInput.value.trim();
  if (!q) return;
  currentView = 'search';
  suggestions.innerHTML = '';
  const meals = await fetchMealsBySearch(q);
  renderRecipes(meals, `Results for “${q}”`);
}

async function handleFilterCategory(category){
  currentView = 'category';
  const meals = await fetchMealsByCategory(category);
  renderRecipes(meals, category);
}

async function showDetails(id){
  const meal = await fetchMealById(id);
  if (!meal) return;
  currentMeal = meal;
  let ingredientsHTML = '';
  for (let i=1;i<=20;i++){
    const ing = meal[`strIngredient${i}`];
    const measure = meal[`strMeasure${i}`];
    if (ing && ing.trim()) ingredientsHTML += `<li>${escapeHtml(ing)} — <b>${escapeHtml(measure||'')}</b></li>`;
  }

  modalBody.innerHTML = `
    <img src="${meal.strMealThumb}" alt="${escapeHtml(meal.strMeal)}">
    <h2>${escapeHtml(meal.strMeal)}</h2>
    <p class="meta">${escapeHtml(meal.strCategory)} · ${escapeHtml(meal.strArea)}</p>
    <h3>Ingredients</h3>
    <ul class="ingredients">${ingredientsHTML}</ul>
    <h3>Instructions</h3>
    <p class="instructions">${escapeHtml(meal.strInstructions)}</p>
    ${meal.strYoutube ? `<a class="yt-link" href="${meal.strYoutube}" target="_blank" rel="noopener">Watch on YouTube ↗</a>` : ''}
    <button id="startCookBtn" class="start-cook-btn">👨‍🍳 Start Cooking</button>
  `;

  withViewTransition(() => {
    recipeModal.classList.remove('hidden');
    recipeModal.setAttribute('aria-hidden','false');
  });
  document.body.classList.add('no-scroll');
  recipeModal.querySelector('.modal-content')?.focus();
  document.getElementById('startCookBtn').addEventListener('click', startCookMode);
}
function closeRecipeModal(){
  withViewTransition(() => {
    recipeModal.classList.add('hidden');
    recipeModal.setAttribute('aria-hidden','true');
  });
  document.body.classList.remove('no-scroll');
}

/* --------------- Cook Mode --------------- */
function parseSteps(text){
  if (!text) return [];
  let lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (lines.length < 2) {
    lines = text.split(/(?<=\.)\s+(?=[A-Z])/).map(s => s.trim()).filter(Boolean);
  }
  return lines.length ? lines : [text.trim()];
}

async function requestWakeLockFn(){
  try{
    if ('wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLockBadge.classList.remove('hidden');
      wakeLock.addEventListener('release', () => wakeLockBadge.classList.add('hidden'));
    }
  } catch(err){ console.error('Wake lock failed', err); }
}
async function releaseWakeLock(){
  if (wakeLock) { try { await wakeLock.release(); } catch(e){} wakeLock = null; }
  wakeLockBadge.classList.add('hidden');
}

function startCookMode(){
  if (!currentMeal) return;
  cookSteps = parseSteps(currentMeal.strInstructions);
  cookIndex = 0;
  withViewTransition(() => {
    cookModal.classList.remove('hidden');
    cookModal.setAttribute('aria-hidden','false');
  });
  document.body.classList.add('no-scroll');
  renderCookStep();
  requestWakeLockFn();
  if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
    Notification.requestPermission().catch(() => {});
  }
}

function closeCookMode(){
  withViewTransition(() => {
    cookModal.classList.add('hidden');
    cookModal.setAttribute('aria-hidden','true');
  });
  document.body.classList.remove('no-scroll');
  releaseWakeLock();
}

function findDurations(text){
  const matches = [];
  const re = /(\d+)\s*(hour|hr|minute|min|second|sec)s?\b/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    let seconds = parseInt(m[1], 10);
    const unit = m[2].toLowerCase();
    if (unit.startsWith('hour') || unit === 'hr') seconds *= 3600;
    else if (unit.startsWith('min')) seconds *= 60;
    matches.push({ label: m[0], seconds });
  }
  return matches;
}

function renderCookStep(){
  cookStepIndicator.textContent = `Step ${cookIndex + 1} of ${cookSteps.length}`;
  cookTitle.textContent = currentMeal.strMeal;
  const stepText = cookSteps[cookIndex];
  cookStepText.textContent = stepText;

  const durations = findDurations(stepText);
  cookTimerArea.innerHTML = durations.length
    ? durations.map((d, i) => `<button class="timer-chip" data-seconds="${d.seconds}" data-label="${escapeHtml(d.label)}" data-key="${cookIndex}-${i}">⏱ Set timer: ${escapeHtml(d.label)}</button>`).join('')
    : '';

  cookPrev.disabled = cookIndex === 0;
  cookNext.textContent = cookIndex === cookSteps.length - 1 ? 'Finish ✓' : 'Next →';
}

cookTimerArea.addEventListener('click', (e) => {
  const chip = e.target.closest('.timer-chip');
  if (!chip || chip.classList.contains('running')) return;
  let remaining = parseInt(chip.dataset.seconds, 10);
  const label = chip.dataset.label;
  chip.classList.add('running');
  const tick = () => {
    const mm = String(Math.floor(remaining / 60)).padStart(2,'0');
    const ss = String(remaining % 60).padStart(2,'0');
    chip.textContent = `⏱ ${mm}:${ss}`;
    if (remaining <= 0) {
      clearInterval(interval);
      chip.textContent = `✔ ${label} done`;
      showToast(`Timer done: ${label}`);
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification('Timer done', { body: label });
      }
      return;
    }
    remaining--;
  };
  tick();
  const interval = setInterval(tick, 1000);
});

cookPrev.addEventListener('click', () => {
  if (cookIndex > 0) { cookIndex--; withViewTransition(renderCookStep); }
});
cookNext.addEventListener('click', () => {
  if (cookIndex < cookSteps.length - 1) { cookIndex++; withViewTransition(renderCookStep); }
  else { closeCookMode(); showToast('Enjoy your meal! 🍽️'); }
});
closeCook.addEventListener('click', closeCookMode);
cookModal.addEventListener('click', (e) => { if (e.target === cookModal) closeCookMode(); });

async function toggleFavoriteById(id){
  const idx = favorites.findIndex(f => f.id === id);
  if (idx !== -1) {
    favorites.splice(idx,1); saveFavorites(); showToast('Removed from favorites');
  } else {
    let found = (lastResults || []).find(m => m.idMeal === id) || (favorites.find(f=>f.id===id));
    let meal = found ? { idMeal: found.idMeal || found.id, strMeal: found.strMeal || found.name, strMealThumb: found.strMealThumb || found.img } : await fetchMealById(id);
    if (!meal) return;
    favorites.push({ id: meal.idMeal, name: meal.strMeal, img: meal.strMealThumb });
    saveFavorites(); showToast('Saved to favorites');
  }
  if (currentView === 'favorites') renderFavoritesView(); else renderRecipes(lastResults);
  if (document.getElementById('view-favorites').classList.contains('active')) renderFavoritesView();
  if (document.getElementById('view-planner').classList.contains('active')) renderPlannerFavorites();
}

/* suggestions (debounced) */
let suggestionTimer = null;
function showSuggestionsDebounced(q){
  if (!q || q.length < 2) { suggestions.innerHTML = ''; return; }
  if (suggestionTimer) clearTimeout(suggestionTimer);
  suggestionTimer = setTimeout(async () => {
    const meals = await fetchMealsBySearch(q);
    hideLoading();
    suggestions.innerHTML = '';
    if (!meals || !meals.length) return;
    meals.slice(0,6).forEach(m => {
      const div = document.createElement('div');
      div.textContent = m.strMeal;
      div.addEventListener('click', () => { searchInput.value = m.strMeal; suggestions.innerHTML = ''; handleSearch(); });
      suggestions.appendChild(div);
    });
  }, 220);
}

async function loadRecipeOfTheDay(){
  const meal = await fetchRandomMeal();
  if (!meal) return;
  recipeOfDay.innerHTML = `
    <div class="r-left"><img src="${meal.strMealThumb}" alt="${escapeHtml(meal.strMeal)}" loading="lazy"></div>
    <div class="r-right">
      <span class="r-tag">Today's pick</span>
      <h2>${escapeHtml(meal.strMeal)}</h2>
      <p>${escapeHtml(meal.strInstructions ? meal.strInstructions.substring(0, 150) + '…' : '')}</p>
      <div class="actions">
        <button class="btn view-btn" data-id="${meal.idMeal}">View recipe</button>
        <button class="btn fav-btn ${favorites.some(f=>f.id===meal.idMeal) ? 'active':''}" data-id="${meal.idMeal}">${favorites.some(f=>f.id===meal.idMeal) ? 'Saved':'Save'}</button>
      </div>
    </div>`;
}

/* --------------- Advanced search: ingredients, cuisine, sort --------------- */
ingredientsBtn.addEventListener('click', async () => {
  const meals = await fetchMealsByIngredients(ingredientsInput.value);
  currentView = 'category';
  renderRecipes(meals, `Matches for “${ingredientsInput.value.trim()}”`);
});
cuisineSelect.addEventListener('change', async () => {
  if (!cuisineSelect.value) return;
  currentView = 'category';
  const meals = await fetchMealsByArea(cuisineSelect.value);
  renderRecipes(meals, cuisineSelect.value + ' cuisine');
});
sortSelect.addEventListener('change', () => {
  if (!sortSelect.value || !lastResults.length) return;
  lastResults.sort((a,b) => sortSelect.value === 'az'
    ? a.strMeal.localeCompare(b.strMeal)
    : b.strMeal.localeCompare(a.strMeal));
  renderRecipes(lastResults);
});

/* --------------- Command palette --------------- */
function openPalette(){
  commandPalette.classList.remove('hidden');
  commandPalette.setAttribute('aria-hidden','false');
  paletteInput.value = '';
  paletteResults.innerHTML = '';
  setTimeout(() => paletteInput.focus(), 30);
}
function closePalette(){
  commandPalette.classList.add('hidden');
  commandPalette.setAttribute('aria-hidden','true');
}
paletteBtn.addEventListener('click', openPalette);
commandPalette.addEventListener('click', (e) => { if (e.target === commandPalette) closePalette(); });

let paletteTimer = null;
paletteInput.addEventListener('input', (e) => {
  const q = e.target.value.trim();
  if (paletteTimer) clearTimeout(paletteTimer);
  if (q.length < 2) { paletteResults.innerHTML = ''; return; }
  paletteTimer = setTimeout(async () => {
    const data = await apiGet(`https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(q)}`).catch(() => ({meals: []}));
    const meals = (data.meals || []).slice(0, 8);
    if (!meals.length) { paletteResults.innerHTML = `<div class="palette-empty">No matches</div>`; return; }
    paletteResults.innerHTML = meals.map(m => `
      <div class="palette-result" data-id="${m.idMeal}">
        <img src="${m.strMealThumb}" alt="">
        <span>${escapeHtml(m.strMeal)}</span>
      </div>`).join('');
  }, 200);
});
paletteResults.addEventListener('click', (e) => {
  const row = e.target.closest('.palette-result');
  if (!row) return;
  closePalette();
  showDetails(row.dataset.id);
});

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    openPalette();
  }
  if (e.key === 'Escape') {
    if (!commandPalette.classList.contains('hidden')) closePalette();
    if (!pickerModal.classList.contains('hidden')) closePickerModal();
    if (!cookModal.classList.contains('hidden')) closeCookMode();
    if (!recipeModal.classList.contains('hidden')) closeRecipeModal();
    if (document.body.classList.contains('nav-open')) {
      document.body.classList.remove('nav-open');
      hamburger.setAttribute('aria-expanded','false');
    }
  }
});

/* --------------- Meal Planner --------------- */
function renderPlannerFavorites(){
  if (!favorites.length) {
    plannerFavorites.innerHTML = `<div class="empty-state" style="padding:20px;"><strong>No favorites yet</strong>Save a recipe first to add it here.</div>`;
    return;
  }
  plannerFavorites.innerHTML = favorites.map(f => `
    <div class="planner-chip" draggable="true" data-id="${f.id}" data-name="${escapeHtml(f.name)}" data-img="${f.img}">
      <img src="${f.img}" alt="">
      <span>${escapeHtml(f.name)}</span>
    </div>`).join('');

  plannerFavorites.querySelectorAll('.planner-chip').forEach(chip => {
    chip.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', JSON.stringify({ id: chip.dataset.id, name: chip.dataset.name, img: chip.dataset.img }));
    });
  });
}

function renderPlanner(){
  renderPlannerFavorites();
  plannerGrid.innerHTML = DAYS.map(day => `
    <div class="planner-day">
      <h4>${day}</h4>
      ${SLOTS.map(slot => {
        const meal = mealPlan[day][slot];
        if (meal) {
          return `<div class="planner-slot filled" data-day="${day}" data-slot="${slot}">
            <img src="${meal.img}" alt="">
            <span class="slot-name">${escapeHtml(meal.name)}</span>
            <button class="slot-remove" data-day="${day}" data-slot="${slot}" aria-label="Remove">&times;</button>
          </div>`;
        }
        return `<div class="planner-slot" data-day="${day}" data-slot="${slot}">+ ${slot}</div>`;
      }).join('')}
    </div>`).join('');

  plannerGrid.querySelectorAll('.planner-slot').forEach(slotEl => {
    slotEl.addEventListener('dragover', (e) => { e.preventDefault(); slotEl.classList.add('drag-over'); });
    slotEl.addEventListener('dragleave', () => slotEl.classList.remove('drag-over'));
    slotEl.addEventListener('drop', (e) => {
      e.preventDefault();
      slotEl.classList.remove('drag-over');
      try {
        const meal = JSON.parse(e.dataTransfer.getData('text/plain'));
        assignMeal(slotEl.dataset.day, slotEl.dataset.slot, meal);
      } catch(err){ console.error(err); }
    });
    slotEl.addEventListener('click', (e) => {
      if (e.target.classList.contains('slot-remove')) return;
      openPicker(slotEl.dataset.day, slotEl.dataset.slot);
    });
  });

  plannerGrid.querySelectorAll('.slot-remove').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      mealPlan[btn.dataset.day][btn.dataset.slot] = null;
      savePlan();
      renderPlanner();
      showToast('Removed from planner');
    });
  });
}

function assignMeal(day, slot, meal){
  mealPlan[day][slot] = meal;
  savePlan();
  renderPlanner();
  showToast(`Added to ${day} ${slot}`);
}

function openPicker(day, slot){
  if (!favorites.length) { showToast('Save some favorites first to plan meals.'); return; }
  pickerTarget = { day, slot };
  pickerList.innerHTML = favorites.map(f => `
    <div class="picker-item" data-id="${f.id}" data-name="${escapeHtml(f.name)}" data-img="${f.img}">
      <img src="${f.img}" alt="">
      <span>${escapeHtml(f.name)}</span>
    </div>`).join('');
  pickerModal.classList.remove('hidden');
  pickerModal.setAttribute('aria-hidden','false');
}
function closePickerModal(){
  pickerModal.classList.add('hidden');
  pickerModal.setAttribute('aria-hidden','true');
  pickerTarget = null;
}
closePicker.addEventListener('click', closePickerModal);
pickerModal.addEventListener('click', (e) => { if (e.target === pickerModal) closePickerModal(); });
pickerList.addEventListener('click', (e) => {
  const item = e.target.closest('.picker-item');
  if (!item || !pickerTarget) return;
  assignMeal(pickerTarget.day, pickerTarget.slot, { id: item.dataset.id, name: item.dataset.name, img: item.dataset.img });
  closePickerModal();
});

/* --------------- Shopping list --------------- */
function renderShoppingList(){
  if (!shoppingItems.length) {
    shoppingListEl.innerHTML = `<div class="empty-state"><strong>Your list is empty</strong>Generate one from your planner or add items manually.</div>`;
    return;
  }
  shoppingListEl.innerHTML = shoppingItems.map(item => `
    <li class="${item.checked ? 'checked' : ''}" data-id="${item.id}">
      <input type="checkbox" ${item.checked ? 'checked' : ''} data-id="${item.id}">
      <span>${escapeHtml(item.text)}</span>
      <button data-id="${item.id}" aria-label="Remove">&times;</button>
    </li>`).join('');
}

genShoppingBtn.addEventListener('click', async () => {
  const plannedIds = new Set();
  DAYS.forEach(d => SLOTS.forEach(s => { if (mealPlan[d][s]) plannedIds.add(mealPlan[d][s].id); }));
  if (!plannedIds.size) { showToast('Add meals to your planner first.'); return; }

  showToast('Building your shopping list…');
  const generated = [];
  for (const id of plannedIds) {
    const meal = await fetchMealById(id);
    if (!meal) continue;
    for (let i=1;i<=20;i++){
      const ing = meal[`strIngredient${i}`];
      const measure = meal[`strMeasure${i}`];
      if (ing && ing.trim()) {
        generated.push({ id: `gen-${id}-${i}`, text: `${ing}${measure && measure.trim() ? ' — ' + measure.trim() : ''} (${meal.strMeal})`, checked: false, manual: false });
      }
    }
  }
  shoppingItems = shoppingItems.filter(i => i.manual).concat(generated);
  saveShopping();
  switchView('shopping');
  showToast('Shopping list ready');
});

addShopItemBtn.addEventListener('click', () => {
  const text = shopItemInput.value.trim();
  if (!text) return;
  shoppingItems.push({ id: `manual-${Date.now()}`, text, checked: false, manual: true });
  shopItemInput.value = '';
  saveShopping();
  renderShoppingList();
});
shopItemInput.addEventListener('keyup', (e) => { if (e.key === 'Enter') addShopItemBtn.click(); });

clearShopBtn.addEventListener('click', () => {
  if (!shoppingItems.length) return;
  if (!confirm('Clear the entire shopping list?')) return;
  shoppingItems = [];
  saveShopping();
  renderShoppingList();
});

shoppingListEl.addEventListener('click', (e) => {
  if (e.target.matches('input[type="checkbox"]')) {
    const item = shoppingItems.find(i => i.id === e.target.dataset.id);
    if (item) { item.checked = e.target.checked; saveShopping(); renderShoppingList(); }
  }
  if (e.target.matches('button[data-id]')) {
    shoppingItems = shoppingItems.filter(i => i.id !== e.target.dataset.id);
    saveShopping();
    renderShoppingList();
  }
});

/* --------------- Events --------------- */
searchBtn.addEventListener('click', handleSearch);
searchInput.addEventListener('keyup', (e) => { if (e.key === 'Enter') handleSearch(); else showSuggestionsDebounced(e.target.value); });

filtersRow.addEventListener('click', (e) => {
  if (e.target.matches('.filter-btn')) handleFilterCategory(e.target.dataset.category);
});

randomBtn.addEventListener('click', async () => {
  const meal = await fetchRandomMeal();
  if (meal) showDetails(meal.idMeal);
});

themeToggle.addEventListener('click', () => {
  document.body.classList.toggle('dark');
  const pressed = document.body.classList.contains('dark');
  themeToggle.setAttribute('aria-pressed', String(pressed));
  localStorage.setItem('theme', pressed ? 'dark' : 'light');
});

closeModal.addEventListener('click', closeRecipeModal);
recipeModal.addEventListener('click', (e) => { if (e.target === recipeModal) closeRecipeModal(); });

document.addEventListener('click', (e) => {
  if (e.target.matches('.view-btn')) {
    const id = e.target.dataset.id;
    if (id) showDetails(id);
    return;
  }
  if (e.target.matches('.fav-btn')) {
    const id = e.target.dataset.id;
    if (id) toggleFavoriteById(id);
    return;
  }
});

hamburger.addEventListener('click', () => {
  const open = document.body.classList.toggle('nav-open');
  hamburger.setAttribute('aria-expanded', String(open));
});

/* --------------- PWA --------------- */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(err => console.error('SW registration failed', err));
  });
}

/* --------------- Init on load --------------- */
window.addEventListener('load', async () => {
  if (localStorage.getItem('theme') === 'dark') {
    document.body.classList.add('dark');
    themeToggle.setAttribute('aria-pressed', 'true');
  }
  loadCategories();
  loadCuisines();
  await loadRecipeOfTheDay();
  const initial = await fetchMealsBySearch('chicken');
  renderRecipes(initial.slice(0,12), "Today's picks");
});
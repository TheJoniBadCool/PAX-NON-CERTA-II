const boardLayoutSelect = document.getElementById('board-layout');
const boardLayoutMain = document.querySelector('main');

function refreshBoardPlayerActions() {
    if (typeof updateBoardPlayerActions === 'function') updateBoardPlayerActions();
}

boardLayoutSelect.addEventListener('change', () => {
    boardLayoutMain.classList.toggle('layout-board-left', boardLayoutSelect.value === 'left');
    boardLayoutMain.classList.toggle('layout-board-center', boardLayoutSelect.value === 'center');
    refreshBoardPlayerActions();
});

if (typeof window !== 'undefined') window.addEventListener('resize', refreshBoardPlayerActions);

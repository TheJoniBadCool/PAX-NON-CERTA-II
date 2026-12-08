const boardLayoutButton = document.getElementById('btn-board-layout');
const boardLayoutMain = document.querySelector('main');

boardLayoutButton.addEventListener('click', () => {
    const boardLeft = boardLayoutButton.getAttribute('aria-pressed') !== 'true';
    boardLayoutMain.classList.toggle('layout-board-left', boardLeft);
    boardLayoutButton.setAttribute('aria-pressed', String(boardLeft));
});

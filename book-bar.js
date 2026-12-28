/* "Book a call" bar pinned to the bottom of the screen on phones */
(function () {
  function add() {
    if (!document.body || document.querySelector(".wb-bar")) return;
    var bar = document.createElement("div");
    bar.className = "wb-bar";
    bar.innerHTML = '<a href="https://tidycal.com/webuildmedia/discoverycall">Book a call</a>';
    document.body.appendChild(bar);
  }
  window.addEventListener("load", function () {
    add();
    new MutationObserver(add).observe(document.documentElement, { childList: true, subtree: true });
  });
})();

/* Checkbox to replace a textarea with a markdown editor with preview.

   Attributes of the checkbox:
     data-markdown-for    id of the textarea
     data-markdown-type   name of the form field for the type of the message

   Messages are plain text unless the checkbox is checked. The label with
   the checkbox is hidden in the template, as it needs JavaScript.
*/
(function () {
  'use strict';

  // Icons of the toolbar, lines in a box of 16x16
  var icons = {
    'bold': 'M5 3h4a2.5 2.5 0 0 1 0 5H5zM5 8h5a2.5 2.5 0 0 1 0 5H5z',
    'italic': 'M7 3h5M4 13h5M9.5 3l-3 10',
    'heading': 'M4 3v10M12 3v10M4 8h8',
    'quote': 'M3 3v10M6.5 4.5h7M6.5 8h7M6.5 11.5h4',
    'unordered-list': 'M6.5 4h7M6.5 8h7M6.5 12h7M3 4h.01M3 8h.01M3 12h.01',
    'ordered-list': 'M7 4h6.5M7 8h6.5M7 12h6.5M2.5 3l1-.7v3.4' +
                    'M2.3 10.6a1 1 0 0 1 1.9.4c0 .8-1.9 1.4-1.9 2.4h2',
    'code': 'M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5',
    'link': 'M7 9.2a2.6 2.6 0 0 0 3.8.2l2-2a2.6 2.6 0 0 0-3.7-3.7l-1 1' +
            'M9 6.8a2.6 2.6 0 0 0-3.8-.2l-2 2a2.6 2.6 0 0 0 3.7 3.7l1-1',
    'table': 'M2.5 3h11v10h-11zM2.5 6.5h11M2.5 9.8h11M8 3v10',
    'preview': 'M1.5 8S4 3.7 8 3.7 14.5 8 14.5 8 12 12.3 8 12.3 1.5 8 1.5 8z' +
               'M8 6.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6z',
    'side-by-side': 'M2.5 3h11v10h-11zM8 3v10',
    'fullscreen': 'M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10'
  };

  function button(name, action, title, noDisable) {
    return { name: name, action: action, title: title,
             icon: '<svg viewBox="0 0 16 16" aria-hidden="true">' +
                   '<path d="' + icons[name] + '"/></svg>',
             className: 'markdown-button-' + name,
             // the editor disables all other buttons in the preview
             noDisable: noDisable };
  }

  function createEditor(textarea) {
    return new EasyMDE({
      element: textarea,
      // these would be loaded from a CDN
      autoDownloadFontAwesome: false,
      spellChecker: false,
      status: false,
      minHeight: '12em',
      sideBySideFullscreen: false,
      renderingConfig: {
        singleLineBreaks: true,
        // The note can be set with a link (issue1?@note=...), so the
        // preview must not trust it.
        sanitizerFunction: function (html) {
          return DOMPurify.sanitize(html);
        }
      },
      toolbar: [
        button('bold', EasyMDE.toggleBold, 'Bold'),
        button('italic', EasyMDE.toggleItalic, 'Italic'),
        button('heading', EasyMDE.toggleHeadingSmaller, 'Heading'),
        '|',
        button('unordered-list', EasyMDE.toggleUnorderedList, 'List'),
        button('ordered-list', EasyMDE.toggleOrderedList, 'Numbered list'),
        button('quote', EasyMDE.toggleBlockquote, 'Quote'),
        '|',
        button('code', EasyMDE.toggleCodeBlock, 'Code'),
        button('link', EasyMDE.drawLink, 'Link'),
        button('table', EasyMDE.drawTable, 'Table'),
        button('preview', EasyMDE.togglePreview, 'Preview', true),
        button('side-by-side', EasyMDE.toggleSideBySide,
               'Preview next to the text', true),
        button('fullscreen', EasyMDE.toggleFullScreen, 'Full screen', true)
      ]
    });
  }

  function setup(checkbox) {
    var textarea = document.getElementById(checkbox.dataset.markdownFor);
    var editor = null;
    var type = document.createElement('input');
    type.type = 'hidden';
    type.name = checkbox.dataset.markdownType;
    type.value = 'text/markdown';

    // the user can change the size of the editor
    var resizeObserver = new ResizeObserver(function () {
      if (editor) {
        editor.codemirror.refresh();
      }
    });

    function update() {
      if (checkbox.checked && !editor) {
        editor = createEditor(textarea);
        resizeObserver.observe(editor.codemirror.getWrapperElement());
        textarea.form.appendChild(type);
      } else if (!checkbox.checked && editor) {
        resizeObserver.disconnect();
        // keeps the text
        editor.toTextArea();
        editor = null;
        type.remove();
      }
    }

    checkbox.addEventListener('change', function () {
      update();
      if (editor) {
        editor.codemirror.focus();
      } else {
        textarea.focus();
      }
    });
    checkbox.closest('label').hidden = false;
    update();
  }

  // the scripts are loaded with defer, the document is complete
  if (window.EasyMDE && window.DOMPurify) {
    document.querySelectorAll('input[data-markdown-for]')
      .forEach(setup);
  }
})();

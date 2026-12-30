/** @type {Sanitizer | undefined} */
let sanitizer

/** @type {import('vue').FunctionDirective<HTMLElement, string, 'lenient'>} */
export const vSaferHtml = (element, { value, oldValue, modifiers }) => {
  if (oldValue === null || value !== oldValue) {
    if (modifiers.lenient) {
      // Use the default browser sanitizer configuration e.g. for the changelog
      element.setHTML(value)
    } else {
      // Use a much stricter sanitzer configuration, should be used in most places
      if (sanitizer === undefined) {
        sanitizer = new Sanitizer({
          comments: false,
          elements: [
            'br',
            'b',
            'i',
            's',
            {
              name: 'a',
              attributes: ['data-time', 'dir', 'href', 'lang', 'tabindex']
            },
            // live chat emojis (see parseLocalTextRuns)
            {
              name: 'img',
              attributes: ['alt', 'height', 'loading', 'src', 'style', 'title', 'width']
            }
          ]
        })
      }

      element.setHTML(value, { sanitizer })
    }
  }
}

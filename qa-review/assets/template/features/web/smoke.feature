@web @smoke
Feature: Site health
  Visitors need the site to load cleanly before anything else matters.

  Scenario: The home page loads without errors
    Given I open the page "/"
    Then the page loads without console errors

  @a11y
  Scenario: The home page is usable with assistive technology
    Given I open the page "/"
    Then the page has no serious accessibility violations

import { StateLayer } from '@literal-ui/core'
import { useEffect, useMemo } from 'react'
import { VscCollapseAll, VscExpandAll } from 'react-icons/vsc'

import {
  useAction,
  useSetAction,
  useLibrary,
  useList,
  useMobile,
  useTranslation,
} from '@flow/reader/hooks'
import {
  compareHref,
  dfs,
  flatTree,
  INavItem,
  reader,
  useReaderSnapshot,
} from '@flow/reader/models'

import { Row } from '../Row'
import { PaneViewProps, PaneView, Pane } from '../base'

export const TocView: React.FC<PaneViewProps> = (props) => {
  const mobile = useMobile()
  return (
    <PaneView {...props}>
      {mobile || <LibraryPane />}
      <TocPane />
    </PaneView>
  )
}

const LibraryPane: React.FC = () => {
  const books = useLibrary()
  const t = useTranslation('toc')
  return (
    <Pane headline={t('library')} preferredSize={240}>
      {books?.map((book) => (
        <button
          key={book.id}
          className="relative w-full truncate py-1 pl-5 pr-3 text-left"
          title={book.name}
          draggable
          onClick={() => reader.addTab(book)}
          onDragStart={(e) => {
            e.dataTransfer.setData('text/plain', book.id)
          }}
        >
          <StateLayer />
          {book.name}
        </button>
      ))}
    </Pane>
  )
}

const TocPane: React.FC = () => {
  const t = useTranslation()
  const { focusedBookTab } = useReaderSnapshot()
  const [action] = useAction()
  const loadOutline = focusedBookTab?.loadPdfOutline
  useEffect(() => {
    if (action === 'toc') void loadOutline?.()
  }, [action, loadOutline])
  const pdfOutline = focusedBookTab?.pdfOutline
  const pages = focusedBookTab?.pdfPageCount ?? 0
  const toc = useMemo(() => {
    if (pdfOutline?.length === 0)
      return Array.from(
        { length: pages },
        (_, i): INavItem => ({
          id: 'page-' + i,
          href: 'pdf:' + (i + 1),
          label: t('pdf.page_label').replace('{n}', String(i + 1)),
        }),
      )
    return (pdfOutline ?? focusedBookTab?.nav?.toc) as INavItem[] | undefined
  }, [pdfOutline, pages, focusedBookTab?.nav?.toc, t])
  const rows = useMemo(() => toc?.flatMap((i) => flatTree(i)), [toc])
  const expanded = toc?.some((r) => r.expanded)
  const currentNavItem = focusedBookTab?.currentNavItem

  const { outerRef, innerRef, items, scrollToItem } = useList(rows)

  return (
    <Pane
      headline={t('toc.title')}
      ref={outerRef}
      actions={
        pdfOutline?.length === 0
          ? []
          : [
              {
                id: expanded ? 'collapse-all' : 'expand-all',
                title: t(
                  expanded ? 'action.collapse_all' : 'action.expand_all',
                ),
                Icon: expanded ? VscCollapseAll : VscExpandAll,
                handle() {
                  ;(
                    reader.focusedBookTab?.pdfOutline ??
                    reader.focusedBookTab?.nav?.toc
                  )?.forEach((r) =>
                    dfs(r as INavItem, (i) => (i.expanded = !expanded)),
                  )
                },
              },
            ]
      }
    >
      {rows && (
        <div ref={innerRef} data-pdf-scroll={pages ? true : undefined}>
          {items.map(({ index }) => (
            <TocRow
              key={index}
              currentNavItem={currentNavItem as INavItem}
              item={rows[index]}
              onActivate={() => scrollToItem(index)}
            />
          ))}
        </div>
      )}
    </Pane>
  )
}

interface TocRowProps {
  currentNavItem?: INavItem
  item?: INavItem
  onActivate: () => void
}
const TocRow: React.FC<TocRowProps> = ({
  currentNavItem,
  item,
  onActivate,
}) => {
  const mobile = useMobile()
  const setAction = useSetAction()
  if (!item) return null
  const { label, subitems, depth, expanded, id, href } = item
  const tab = reader.focusedBookTab

  return (
    <Row
      title={label.trim()}
      depth={depth}
      active={href === currentNavItem?.href}
      expanded={expanded}
      subitems={subitems}
      onClick={() => {
        if (tab?.book.format === 'pdf') {
          if (href) {
            tab.display(href)
            if (mobile) setAction(undefined)
          } else tab.toggle(item.id)
          return
        }
        const [, id] = href.split('#')
        const section = tab?.sections?.find((s) => compareHref(s.href, href))

        if (!section) return

        if (id) {
          tab?.displayFromSelector(`#${id}`, section, false)
        } else {
          tab?.display(section.href, false)
        }
      }}
      // `tab` can not be proxy here
      toggle={() => tab?.toggle(id)}
      onActivate={onActivate}
    />
  )
}

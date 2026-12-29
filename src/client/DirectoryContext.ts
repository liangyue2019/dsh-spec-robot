import { createContext } from 'react'
import type { ClientContext } from './types'

// 共享两个插槽的上下文；原生目录服务只在用户点击时读取。
export const DirectoryContext = createContext<Pick<ClientContext, 'get'> | undefined>(undefined)

import * as React from "react";
import ReactLoading from 'react-loading'
import { Link } from 'react-router-dom'
import ResultsEpisodes from "../../components/ResultsEpisodes";
import ResultsFeeds from "../../components/ResultsFeeds";

import { cleanSearchQuery, encodeSearch, isValidURL, titleizeString, updateTitle } from '../../utils'
import { authenticatedFetch } from '../../utils/auth'

import './styles.scss'

interface IProps {
    results?: Array<{}>
    location: any
    history?: any
}

export default class Results extends React.PureComponent<IProps> {
    state = {
        query: "",
        searchType: "all",
        results: [],
        loading: true,
    }
    _isMounted = false

    async componentDidMount(): Promise<void> {
        this._isMounted = true

        await this.fetchResults()
    }

    componentWillUnmount() {
        this._isMounted = false
    }

    async componentDidUpdate(prevProps) {
        let query = cleanSearchQuery(this.props.location.search)
        let prevQuery = cleanSearchQuery(prevProps.location.search)

        let searchType = cleanSearchQuery(this.props.location.search, "type").toLowerCase()
        let prevSearchType = cleanSearchQuery(prevProps.location.search, "type").toLowerCase()

        if (
            (query !== prevQuery) ||
            (searchType !== prevSearchType)
        ) {
            this.setState({
                loading: true,
            })
            await this.fetchResults()
        }
    }

    fetchResults = async () => {
        const query = cleanSearchQuery(this.props.location.search)
        let searchType = cleanSearchQuery(this.props.location.search, "type").toLowerCase()
        if (searchType === "") {
            searchType = "all"
        }

        // check if id or guid may have been entered
        const number = Number(query)
        let feedIdResult = null
        let guidResult = null
        if (query && searchType !== "person"){
            if (!isNaN(number)) {
                feedIdResult = await (await this.getFeedById(query))?.feed
                // check if a feed object. When query isn't a valid ID, returns list instead of empty object
                if (feedIdResult.id === undefined) {
                    feedIdResult = null
                }
            }
            // check if guid if no feed returned
            guidResult = await (await this.getPodcastInfoGuid(query))?.feed
            // check if a feed object. When query isn't a valid ID, returns list instead of empty object
            if (guidResult.id === undefined){
                guidResult = null
            }
        }

        let results = []
        if (query) {
            switch (searchType) {
                case "music":
                    results = await (await this.getMusicTermSearchResults(query)).feeds as Array<any>
                    break
                case "title":
                    results = await (await this.getTitleSearchResults(query)).feeds as Array<any>
                    break
                case "person":
                    results = await (await this.getPersonSearchResults(query)).items as Array<any>
                    break
                case "all":
                default:
                    results = await (await this.getTermSearchResults(query, true)).feeds as Array<any>
            }
        }

        if (guidResult) {
            results.unshift(guidResult)
        }
        if (feedIdResult) {
            results.unshift(feedIdResult)
        }

        if (this._isMounted) {
            this.setState({
                loading: false,
                query,
                searchType,
                results,
            })
        }
    }

    async getFeedById(query: string) {
        query = encodeSearch(query)
        // noinspection SpellCheckingInspection
        let response = await authenticatedFetch(`/api/podcasts/byfeedid?id=${query}`, {
            // credentials: 'same-origin',
            method: 'GET',
        })
        return await response.json()
    }

    async getPodcastInfoGuid(guid: string) {
        // noinspection SpellCheckingInspection
        let response = await authenticatedFetch(`/api/podcasts/byguid?guid=${encodeSearch(guid)}`, {
            // credentials: 'same-origin',
            method: 'GET',
        })
        return await response.json()
    }

    async getTermSearchResults(query: string, similar: boolean = false) {
        query = encodeSearch(query)
        const similarParam = similar ? "&similar" : ""
        // noinspection SpellCheckingInspection
        let response = await authenticatedFetch(`/api/search/byterm?q=${query}${similarParam}`, {
            // credentials: 'same-origin',
            method: 'GET',
        })
        return await response.json()
    }

    async getTitleSearchResults(query: string) {
        query = encodeSearch(query)
        // noinspection SpellCheckingInspection
        let response = await authenticatedFetch(`/api/search/bytitle?q=${query}`, {
            // credentials: 'same-origin',
            method: 'GET',
        })
        return await response.json()
    }

    async getMusicTermSearchResults(query: string) {
        query = encodeSearch(query)
        // noinspection SpellCheckingInspection
        let response = await authenticatedFetch(`/api/search/music/byterm?q=${query}`, {
            // credentials: 'same-origin',
            method: 'GET',
        })
        return await response.json()
    }

    async getPersonSearchResults(query: string) {
        query = encodeSearch(query)
        // noinspection SpellCheckingInspection
        let response = await authenticatedFetch(`/api/search/byperson?q=${query}&max=1000`, {
            // credentials: 'same-origin',
            method: 'GET',
        })
        return await response.json()
    }

    renderNoResults() {
        const {query, searchType} = this.state

        const isURL = isValidURL(query)

        const noURLSearchType = searchType === "person" || searchType === "title"
        const noResults = 'No results for your search'
        updateTitle(noResults)
        return (
            <div className="results-page">
                {
                    noURLSearchType ?
                        <p>
                            No results for your search term under type "{titleizeString(searchType)}", try
                            searching <Link to={`/search?q=${encodeSearch(query)}&type=all`}>all data</Link>
                        </p>
                        :
                        <p>{noResults}</p>
                }
                {
                    isURL && !noURLSearchType ?
                        <p>
                            {`Add ${query} to index? `}
                            <Link
                                to={`/add?feed=${encodeSearch(query)}`}
                            >
                                Click here
                            </Link>
                        </p>
                        :
                        <p/>
                }
            </div>
        )
    }

    render() {
        const {loading, results, searchType} = this.state
        let query = cleanSearchQuery(this.props.location.search)
        if (results.length === 0 && !loading) {
            return this.renderNoResults()
        }
        if (loading) {
            updateTitle('Loading results ...')
            return (
                <div className="results-page loader-wrapper" style={{height: 300}}>
                    <ReactLoading type="cylon" color="#e90000"/>
                </div>
            )
        }
        updateTitle(`Search results for "${query}" (${searchType})`)
        return (
            <div className="results-page">
                {
                    searchType === "person" ?
                        <ResultsEpisodes episodes={results} initialDisplay={30}/>
                        :
                        <ResultsFeeds results={results} initialDisplay={30}/>
                }
            </div>
        )
    }
}
